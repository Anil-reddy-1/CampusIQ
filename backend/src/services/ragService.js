const pool = require('../config/db');
const { uploadToCloudinary, deleteFromCloudinary } = require('../config/cloudinary');
const { generateEmbedding, generateEmbeddingsBatch } = require('../config/gemini');
const { parseDocument, DocumentTooLongError } = require('./documentParser');
const { NotFoundError, ServiceUnavailableError } = require('../utils/error');
const { cacheKey, getCached, setCached, invalidateUser } = require('../utils/cache');
const logger = require('../utils/logger');

const SEARCH_TTL_SECONDS = 10 * 60;
const NO_TEXT = 'No readable text found. Scanned documents need selectable text.';
const TOO_LONG = 'This document is too long. Split it into smaller files and upload those.';

class RAGService {
  async uploadDocument(userId, file, title) {
    const stored = await uploadToCloudinary(file.path, {
      folder: `campusiq/rag/${userId}`,
      resource_type: 'raw',
    });

    let document;
    try {
      const { rows } = await pool.query(
        `INSERT INTO rag_documents (user_id, title, file_name, file_type, file_size, cloudinary_url, cloudinary_public_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [userId, (title?.trim() || file.originalname.replace(/\.[^/.]+$/, '')).slice(0, 255),
          file.originalname.slice(0, 255), file.extension, file.size, stored.url, stored.publicId]
      );
      document = rows[0];
    } catch (error) {
      await deleteFromCloudinary(stored.publicId, 'raw').catch(() => {});
      throw error;
    }

    this.processDocument(document, file.buffer).catch((error) =>
      logger.error('Document processing crashed', { documentId: document.id, reason: error.message })
    );
    return document;
  }

  async processDocument({ id, user_id: userId, file_type: fileType }, buffer) {
    try {
      const chunks = await parseDocument(buffer, fileType);
      if (chunks.length === 0) return await this.markFailed(id, NO_TEXT);
      const embeddings = await generateEmbeddingsBatch(chunks.map((c) => c.content));
      await this.saveChunks(id, userId, chunks, embeddings);
      await invalidateUser(userId);
    } catch (error) {
      logger.error('Document processing failed', { documentId: id, reason: error.message });
      await this.markFailed(id, error instanceof DocumentTooLongError
        ? TOO_LONG : 'Processing failed. Please try uploading the document again.');
    }
  }

  markFailed(id, message) {
    return pool.query(
      `UPDATE rag_documents SET status = 'failed', error_message = $2, updated_at = NOW() WHERE id = $1`,
      [id, message]
    );
  }

  async saveChunks(documentId, userId, chunks, embeddings) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const [i, chunk] of chunks.entries()) {
        await client.query(
          `INSERT INTO document_chunks (document_id, user_id, chunk_index, content, token_count, page_reference, embedding)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          // Postgres text cannot hold NUL characters, which some PDFs contain.
          [documentId, userId, i, chunk.content.replaceAll('\0', ''), chunk.tokenCount, chunk.pageReference, JSON.stringify(embeddings[i])]
        );
      }
      await client.query(
        `UPDATE rag_documents SET status = 'ready', chunk_count = $2, updated_at = NOW() WHERE id = $1`,
        [documentId, chunks.length]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listDocuments(userId, status) {
    const { rows } = await pool.query(
      `SELECT * FROM rag_documents WHERE user_id = $1 AND ($2::text IS NULL OR status = $2) ORDER BY created_at DESC`,
      [userId, status || null]
    );
    return rows;
  }

  async getDocument(documentId, userId) {
    const { rows } = await pool.query('SELECT * FROM rag_documents WHERE id = $1 AND user_id = $2', [documentId, userId]);
    if (rows.length === 0) throw new NotFoundError(undefined, 'Document');
    return rows[0];
  }

  async deleteDocument(documentId, userId) {
    const document = await this.getDocument(documentId, userId);
    await deleteFromCloudinary(document.cloudinary_public_id, 'raw');
    await pool.query('DELETE FROM rag_documents WHERE id = $1 AND user_id = $2', [documentId, userId]);
    await invalidateUser(userId);
  }

  async semanticSearch(userId, query, topK = 5, documentIds = null) {
    const key = await cacheKey(userId, 'search', [query, topK, documentIds]);
    const cached = await getCached(key);
    if (cached) return cached;

    const embedding = await generateEmbedding(query).catch((error) => {
      logger.error('Search embedding failed', { reason: error.message });
      throw new ServiceUnavailableError('Search is unavailable right now. Please try again shortly.');
    });
    // Filter to this student's chunks first, then rank exactly. Ranking through the
    // shared vector index and filtering afterwards could miss a student's matches.
    const { rows } = await pool.query(
      `WITH mine AS MATERIALIZED (
         SELECT c.content, c.page_reference, c.embedding, d.id AS document_id, d.title AS document_title
         FROM document_chunks c JOIN rag_documents d ON d.id = c.document_id
         WHERE c.user_id = $2 AND ($3::uuid[] IS NULL OR d.id = ANY($3))
       )
       SELECT content, page_reference, document_id, document_title, 1 - (embedding <=> $1::vector) AS similarity
       FROM mine ORDER BY embedding <=> $1::vector LIMIT $4`,
      [JSON.stringify(embedding), userId, documentIds?.length ? documentIds : null, topK]
    );
    const results = rows.map((r) => ({
      documentId: r.document_id,
      documentTitle: r.document_title,
      chunkContent: r.content,
      pageReference: r.page_reference,
      similarity: r.similarity,
    }));
    await setCached(key, results, SEARCH_TTL_SECONDS);
    return results;
  }

  /** Processing runs in-process, so any still running long after a restart was lost. */
  async failInterruptedDocuments() {
    await pool.query(
      `UPDATE rag_documents SET status = 'failed', error_message = 'Processing was interrupted. Please upload again.', updated_at = NOW()
       WHERE status = 'processing' AND updated_at < NOW() - INTERVAL '10 minutes'`
    );
  }
}

module.exports = new RAGService();
