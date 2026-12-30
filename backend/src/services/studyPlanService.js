const pool = require('../config/db');
const weakTopicService = require('./weakTopicService');
const { addDays, buildPlan, daysBetween, localNow } = require('./studyPlanner');
const { AppError, BadRequestError, NotFoundError } = require('../utils/error');
const { invalidateUser } = require('../utils/cache');

const DEFAULT_DAYS = 14;
const DEFAULT_HORIZON_DAYS = 60;
const MAX_DAYS = 90;
const POOR_RESULT = 60;

/** The student's weekly classes; the same timetable confirmed twice counts once. */
async function getClasses(userId, db = pool) {
  const { rows } = await db.query(
    `SELECT DISTINCT day_of_week AS day, to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS end,
            subject_name AS subject, location, semester_start_date::text AS from, semester_end_date::text AS to
     FROM timetable_entries WHERE user_id = $1`,
    [userId]
  );
  return rows;
}

const SESSION_FIELDS = `id, scheduled_date::text AS date, to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS end,
  duration_minutes, subject_name, topic, priority, is_weak_topic, completed_at IS NOT NULL AS completed`;

class StudyPlanService {
  /** Build a plan and replace the current one. Completed sessions are kept as logged study time. */
  async generate(userId, { endDate, hoursPerDay, dayStart, dayEnd, timezone }) {
    const { date: today, time: now } = localNow(timezone);
    if (endDate && (endDate < today || daysBetween(today, endDate) >= MAX_DAYS)) {
      throw new BadRequestError(`Choose an end date within the next ${MAX_DAYS} days.`, 'INVALID_END_DATE');
    }

    const client = await pool.connect();
    let unscheduled;
    try {
      await client.query('BEGIN');
      await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('study_plan:' || $1, 0))`, [userId]);

      const query = async (sql, params) => (await client.query(sql, params)).rows;
      const exams = await query(
        `SELECT subject_name AS subject, exam_date::text AS date, to_char(start_time, 'HH24:MI') AS time
         FROM exam_schedule_entries WHERE user_id = $1 AND exam_date >= $2`, [userId, today]);
      const deadlines = await query(
        `SELECT title, subject_name AS subject, to_char(due_date AT TIME ZONE $2, 'YYYY-MM-DD HH24:MI') AS due
         FROM deadline_records WHERE user_id = $1 AND due_date > NOW()`, [userId, timezone]);
      const poor = await query(
        `SELECT MAX(subject_name) AS subject FROM result_records WHERE user_id = $1
         GROUP BY LOWER(TRIM(subject_name)) HAVING AVG(percentage) < $2`, [userId, POOR_RESULT]);
      const logged = await query(
        `SELECT scheduled_date::text AS date, to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS end
         FROM study_sessions WHERE user_id = $1 AND completed_at IS NOT NULL AND scheduled_date >= $2`, [userId, today]);
      // On this connection: waiting for a second one while holding the first can exhaust the pool.
      const classes = await getClasses(userId, client);
      const weakTopics = await weakTopicService.list(userId, client);

      const end = endDate || this.defaultEnd(today, exams, deadlines);
      const plan = buildPlan({
        today, now, endDate: end, hoursPerDay, dayStart, dayEnd,
        classes, exams, deadlines, weakTopics, poorSubjects: poor.map((r) => r.subject), logged,
      });
      if (plan.sessions.length === 0) {
        const nothing = exams.length + deadlines.length + weakTopics.length + classes.length === 0;
        throw nothing
          ? new AppError('Add your exam schedule, deadlines or timetable on the Extraction page first.', 422, 'NOTHING_TO_PLAN')
          : new AppError('No free study time was found. Try a later end date or a longer study window.', 422, 'NO_FREE_TIME');
      }

      await this.discard(client, userId);
      await client.query(
        `WITH plan AS (
           INSERT INTO study_plans (user_id, start_date, end_date) VALUES ($1, $2, $3) RETURNING id
         )
         INSERT INTO study_sessions (study_plan_id, user_id, scheduled_date, start_time, end_time, duration_minutes,
                                     subject_name, topic, priority, is_weak_topic)
         SELECT plan.id, $1, s.date, s.start, s."end", s.duration, s.subject, s.topic, s.priority, s."isWeak"
         FROM plan, jsonb_to_recordset($4::jsonb) AS s(date date, start time, "end" time, duration int, subject text,
                                                      topic text, priority text, "isWeak" boolean)`,
        [userId, today, end, JSON.stringify(plan.sessions)]
      );
      await client.query('COMMIT');
      ({ unscheduled } = plan);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    await invalidateUser(userId);
    return { ...(await this.getCurrent(userId)), unscheduled };
  }

  /** Plan up to the last exam or deadline in the coming weeks, or two weeks when there is none. */
  defaultEnd(today, exams, deadlines) {
    const horizon = addDays(today, DEFAULT_HORIZON_DAYS);
    const last = [...exams.map((e) => e.date), ...deadlines.map((d) => d.due.slice(0, 10))]
      .filter((d) => d <= horizon).sort().pop();
    if (!last) return addDays(today, DEFAULT_DAYS - 1);
    return last < addDays(today, 6) ? addDays(today, 6) : last;
  }

  /** Remove the current plan; its completed sessions stay, detached, so study hours survive. */
  async discard(client, userId) {
    await client.query('DELETE FROM study_sessions WHERE user_id = $1 AND completed_at IS NULL', [userId]);
    return (await client.query('DELETE FROM study_plans WHERE user_id = $1', [userId])).rowCount;
  }

  async getCurrent(userId) {
    const { rows } = await pool.query(
      `SELECT id, start_date::text, end_date::text, created_at FROM study_plans WHERE user_id = $1`, [userId]);
    if (rows.length === 0) return null;
    const sessions = await pool.query(
      `SELECT ${SESSION_FIELDS} FROM study_sessions WHERE study_plan_id = $1 ORDER BY scheduled_date, start_time`, [rows[0].id]);
    return { ...rows[0], sessions: sessions.rows };
  }

  async setCompleted(userId, sessionId, completed) {
    const { rows } = await pool.query(
      `UPDATE study_sessions SET completed_at = CASE WHEN $3::boolean THEN COALESCE(completed_at, NOW()) END
       WHERE id = $1 AND user_id = $2 AND study_plan_id IS NOT NULL
       RETURNING ${SESSION_FIELDS}`,
      [sessionId, userId, completed]
    );
    if (rows.length === 0) throw new NotFoundError(undefined, 'Study session');
    await invalidateUser(userId);
    return rows[0];
  }

  async remove(userId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('study_plan:' || $1, 0))`, [userId]);
      if ((await this.discard(client, userId)) === 0) throw new NotFoundError(undefined, 'Study plan');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    await invalidateUser(userId);
  }
}

module.exports = new StudyPlanService();
module.exports.getClasses = getClasses;
