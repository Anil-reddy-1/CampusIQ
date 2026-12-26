const pool = require('../config/db');
const { uploadToCloudinary, deleteFromCloudinary } = require('../config/cloudinary');
const { extractData, classifyDocument } = require('../config/gemini');
const { salvage } = require('./salvageExtraction');
const { expandCodes } = require('./timetableCodes');
const { extractionSchemas, confirmationSchemas, DOCUMENT_TYPES, VALIDATE_OPTIONS } = require('./extractionSchemas');
const { BadRequestError, ConflictError, NotFoundError, ValidationError } = require('../utils/error');
const calendarSyncService = require('./calendarSyncService');
const weakTopicService = require('./weakTopicService');
const { invalidateUser } = require('../utils/cache');
const logger = require('../utils/logger');

const MIN_CLASSIFICATION_CONFIDENCE = 0.7;
const MAX_ATTEMPTS = 2;
const LEVELS = ['low', 'medium', 'high'];

class ExtractionService {
  /**
   * Store the document and start extracting it in the background.
   * When the type can't be detected, nothing is stored and the student is
   * asked to resend the file with a type.
   */
  async uploadDocument(userId, file, requestedType) {
    if (requestedType && !DOCUMENT_TYPES.includes(requestedType)) {
      throw new BadRequestError(`Document type must be one of: ${DOCUMENT_TYPES.join(', ')}.`, 'INVALID_DOCUMENT_TYPE');
    }

    const source = { buffer: file.buffer, mimeType: file.mimetype };
    let detected = { type: requestedType, confidence: 1 };
    if (!requestedType) {
      detected = await classifyDocument(source);
      const known = DOCUMENT_TYPES.includes(detected.type);
      if (!known || detected.confidence < MIN_CLASSIFICATION_CONFIDENCE) {
        return { needsManualClassification: true, detectedType: known ? detected.type : null };
      }
    }

    const stored = await uploadToCloudinary(file.path, {
      folder: `campusiq/extraction/${userId}`,
      resource_type: 'auto',
    });

    let job;
    try {
      const { rows } = await pool.query(
        `WITH doc AS (
           INSERT INTO documents (user_id, file_name, file_size, mime_type, cloudinary_url, cloudinary_public_id,
                                  document_type, detected_type, detection_confidence, manual_override)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING id
         )
         INSERT INTO extraction_jobs (document_id, user_id) SELECT id, $1 FROM doc
         RETURNING id, status, created_at`,
        [userId, file.originalname.slice(0, 255), file.size, file.mimetype, stored.url, stored.publicId,
          detected.type, requestedType ? null : detected.type, requestedType ? null : detected.confidence, Boolean(requestedType)]
      );
      job = rows[0];
    } catch (error) {
      await deleteFromCloudinary(stored.publicId, stored.resourceType).catch(() => {});
      throw error;
    }

    this.processJob(job.id, source, detected.type).catch((error) =>
      logger.error('Extraction job crashed', { jobId: job.id, reason: error.message })
    );

    return { job: { ...job, document_type: detected.type, cloudinary_url: stored.url }, needsManualClassification: false };
  }

  async processJob(jobId, source, documentType) {
    await pool.query(`UPDATE extraction_jobs SET status = 'processing', updated_at = NOW() WHERE id = $1`, [jobId]);

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        const raw = await extractData(source, documentType, attempt);
        const { error, value: read } = extractionSchemas[documentType].validate(
          documentType === 'timetable' ? expandCodes(raw) : raw, VALIDATE_OPTIONS);
        // Try again first; then settle for what could be read.
        const value = !error ? read : attempt === MAX_ATTEMPTS - 1 ? salvage(read, error) : null;
        if (!value) throw error;

        await pool.query(
          `UPDATE extraction_jobs
           SET status = 'needs_review', extracted_data = $2, confidence_level = $3, attempt_count = $4, updated_at = NOW()
           WHERE id = $1`,
          [jobId, JSON.stringify(value), error ? 'low' : this.confidence(raw.confidence, attempt), attempt + 1]
        );
        return;
      } catch (error) {
        logger.warn('Extraction attempt failed', { jobId, attempt: attempt + 1, reason: error.message });
      }
    }

    await pool.query(
      `UPDATE extraction_jobs SET status = 'failed', error_message = $2, attempt_count = $3, updated_at = NOW() WHERE id = $1`,
      [jobId, "We couldn't read this document. Enter the details manually or try a clearer image.", MAX_ATTEMPTS]
    );
  }

  /** The model's own rating, one level lower if it needed a retry. */
  confidence(reported, attempt) {
    const level = LEVELS.includes(reported) ? LEVELS.indexOf(reported) : 0;
    return LEVELS[Math.max(0, level - attempt)];
  }

  async getJob(jobId, userId) {
    const { rows } = await pool.query(
      `SELECT j.*, d.cloudinary_url, d.document_type
       FROM extraction_jobs j JOIN documents d ON d.id = j.document_id
       WHERE j.id = $1 AND j.user_id = $2`,
      [jobId, userId]
    );
    if (rows.length === 0) throw new NotFoundError(undefined, 'Extraction job');
    return rows[0];
  }

  /** Save reviewed (or, for failed jobs, manually entered) data. */
  async confirmExtraction(jobId, userId, data) {
    const { count, type } = await this.withOpenJob(jobId, userId, async (client, job) => {
      const { error, value } = confirmationSchemas[job.document_type].validate(data ?? {}, VALIDATE_OPTIONS);
      if (error) {
        const details = error.details.map((d) => ({ field: d.path.join('.'), message: d.message.replace(/"/g, '') }));
        throw new ValidationError(details[0].message, details);
      }
      const count = await this.persist(client, value, job.document_type, userId, jobId);
      await client.query(
        `UPDATE extraction_jobs
         SET status = 'confirmed', extracted_data = $2, error_message = NULL, updated_at = NOW() WHERE id = $1`,
        [jobId, JSON.stringify(value)]
      );
      return { count, type: job.document_type };
    });
    await invalidateUser(userId);
    return {
      createdRecords: count,
      calendarSyncTriggered: type !== 'result' && (await calendarSyncService.trigger(userId)),
    };
  }

  async rejectExtraction(jobId, userId) {
    await this.withOpenJob(jobId, userId, (client) =>
      client.query(
        `UPDATE extraction_jobs SET status = 'failed', error_message = 'Rejected by student', updated_at = NOW() WHERE id = $1`,
        [jobId]
      )
    );
  }

  /** Lock a job that is awaiting a decision, so it can only be confirmed once. */
  async withOpenJob(jobId, userId, action) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT j.status, d.document_type
         FROM extraction_jobs j JOIN documents d ON d.id = j.document_id
         WHERE j.id = $1 AND j.user_id = $2 FOR UPDATE OF j`,
        [jobId, userId]
      );
      if (rows.length === 0) throw new NotFoundError(undefined, 'Extraction job');
      if (!['needs_review', 'failed'].includes(rows[0].status)) {
        throw new ConflictError(
          rows[0].status === 'confirmed' ? 'This extraction was already confirmed.' : 'This document is still being processed.'
        );
      }
      const result = await action(client, rows[0]);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async persist(client, data, documentType, userId, jobId) {
    const insert = (table, row) => {
      const all = { user_id: userId, extraction_job_id: jobId, ...row };
      const columns = Object.keys(all);
      return client.query(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
        columns.map((c) => all[c] ?? null)
      );
    };

    const [table, rows] = {
      timetable: () => ['timetable_entries', data.entries.map((e) => ({
        day_of_week: e.day_of_week, start_time: e.start_time, end_time: e.end_time,
        subject_name: e.subject_name, teacher: e.teacher, location: e.location,
        semester_start_date: data.semester_start_date, semester_end_date: data.semester_end_date,
      }))],
      result: () => ['result_records', data.subjects.map((s) => ({
        exam_label: data.exam_label, subject_name: s.subject_name,
        marks_obtained: s.marks_obtained, max_marks: s.max_marks,
      }))],
      exam_schedule: () => ['exam_schedule_entries', data.exams.map((e) => ({
        subject_name: e.subject_name, exam_date: e.exam_date, start_time: e.start_time, location: e.location,
      }))],
      deadline: () => ['deadline_records', data.deadlines.map((d) => ({
        title: d.title, due_date: d.due_date, subject_name: d.subject_name, type: d.type, description: d.description,
      }))],
    }[documentType]();

    for (const row of rows) await insert(table, row);
    if (documentType === 'result') await weakTopicService.recompute(client, userId);
    return rows.length;
  }

  /** Jobs run in-process, so any still running long after a restart were lost. */
  async failInterruptedJobs() {
    await pool.query(
      `UPDATE extraction_jobs SET status = 'failed', error_message = 'Processing was interrupted. Please upload again.', updated_at = NOW()
       WHERE status IN ('pending', 'processing') AND updated_at < NOW() - INTERVAL '10 minutes'`
    );
  }
}

module.exports = new ExtractionService();
