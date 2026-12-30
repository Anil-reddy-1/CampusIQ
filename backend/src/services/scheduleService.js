const pool = require('../config/db');
const calendarSyncService = require('./calendarSyncService');
const { BadRequestError, NotFoundError } = require('../utils/error');
const { invalidateUser } = require('../utils/cache');

const time = (column) => `to_char(${column}, 'HH24:MI')`;

/** Saved schedule records: API field -> column, and how each is read back. */
const KINDS = {
  timetable: {
    label: 'Timetable entry',
    table: 'timetable_entries',
    order: `array_position(ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'], LOWER(day_of_week)), start_time`,
    columns: {
      dayOfWeek: 'day_of_week', startTime: 'start_time', endTime: 'end_time', subjectName: 'subject_name',
      teacher: 'teacher', location: 'location', semesterStartDate: 'semester_start_date', semesterEndDate: 'semester_end_date',
    },
    read: {
      startTime: time('start_time'), endTime: time('end_time'),
      semesterStartDate: 'semester_start_date::text', semesterEndDate: 'semester_end_date::text',
    },
    check(entry) {
      if (entry.endTime <= entry.startTime) throw new BadRequestError('End time must be after start time');
      if (entry.semesterEndDate <= entry.semesterStartDate) {
        throw new BadRequestError('Semester end date must be after its start date');
      }
    },
  },
  exams: {
    label: 'Exam',
    table: 'exam_schedule_entries',
    order: 'exam_date, exam_schedule_entries.start_time',
    columns: { subjectName: 'subject_name', examDate: 'exam_date', startTime: 'start_time', location: 'location' },
    read: { examDate: 'exam_date::text', startTime: time('start_time') },
  },
  deadlines: {
    label: 'Deadline',
    table: 'deadline_records',
    order: 'due_date',
    columns: { title: 'title', dueDate: 'due_date', subjectName: 'subject_name', type: 'type', description: 'description' },
    read: {},
  },
};

const TERM = 'semester_start_date = $2 AND semester_end_date = $3';

const fields = ({ columns, read }) =>
  ['id', ...Object.entries(columns).map(([name, column]) => `${read[name] || column} AS "${name}"`),
    'calendar_event_id AS "calendarEventId"', 'created_at AS "createdAt"'].join(', ');

class ScheduleService {
  async list(kind, userId) {
    const config = KINDS[kind];
    const { rows } = await pool.query(
      `SELECT ${fields(config)} FROM ${config.table} WHERE user_id = $1 ORDER BY ${config.order}, id`, [userId]);
    return rows;
  }

  async create(kind, userId, values) {
    const config = KINDS[kind];
    const names = Object.keys(values);
    const entry = await this.transaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO ${config.table} (user_id, ${names.map((n) => config.columns[n]).join(', ')})
         VALUES ($1, ${names.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING ${fields(config)}`,
        [userId, ...names.map((n) => values[n])]
      );
      config.check?.(rows[0]);
      return rows[0];
    });
    await invalidateUser(userId);
    return { ...entry, calendarSyncTriggered: await calendarSyncService.trigger(userId) };
  }

  async update(kind, userId, id, changes) {
    const { rows, calendarSyncTriggered } = await this.change(kind, userId, ['id = $2', [id]], changes);
    return { ...rows[0], calendarSyncTriggered };
  }

  async remove(kind, userId, id) {
    const { calendarSyncTriggered } = await this.discard(kind, userId, ['id = $2', [id]]);
    return { calendarSyncTriggered };
  }

  /** Move every class of one term, given its current dates. */
  async updateTerm(userId, { start, end }, dates) {
    const { rows, calendarSyncTriggered } = await this.change('timetable', userId, [TERM, [start, end]], dates);
    return { count: rows.length, calendarSyncTriggered };
  }

  async removeTerm(userId, { start, end }) {
    return this.discard('timetable', userId, [TERM, [start, end]]);
  }

  /** `where` is [condition using $2 onwards, its values]; $1 is always the owner. */
  async change(kind, userId, [condition, values], changes) {
    const config = KINDS[kind];
    const names = Object.keys(changes);
    const rows = await this.transaction(async (client) => {
      const offset = values.length + 2;
      const result = await client.query(
        `UPDATE ${config.table} SET ${names.map((n, i) => `${config.columns[n]} = $${i + offset}`).join(', ')}, updated_at = NOW()
         WHERE user_id = $1 AND ${condition} RETURNING ${fields(config)}`,
        [userId, ...values, ...names.map((n) => changes[n])]
      );
      if (result.rows.length === 0) throw new NotFoundError(undefined, config.label);
      result.rows.forEach((row) => config.check?.(row));
      return result.rows;
    });
    await invalidateUser(userId);
    return { rows, calendarSyncTriggered: await calendarSyncService.trigger(userId) };
  }

  async discard(kind, userId, [condition, values]) {
    const { table, label } = KINDS[kind];
    const count = await this.transaction(async (client) => {
      // The rows go, so note the events that still have to be removed from Google.
      const { rows } = await client.query(
        `WITH gone AS (
           DELETE FROM ${table} WHERE user_id = $1 AND ${condition} RETURNING id, calendar_event_id
         ), noted AS (
           INSERT INTO calendar_sync_log (user_id, source_table, source_id, action, calendar_event_id, status)
           SELECT $1, '${table}', id, 'deleted', calendar_event_id, 'pending' FROM gone WHERE calendar_event_id IS NOT NULL
         )
         SELECT COUNT(*)::int AS count FROM gone`,
        [userId, ...values]
      );
      if (rows[0].count === 0) throw new NotFoundError(undefined, label);
      return rows[0].count;
    });
    await invalidateUser(userId);
    return { count, calendarSyncTriggered: await calendarSyncService.trigger(userId) };
  }

  async transaction(action) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await action(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

module.exports = new ScheduleService();
