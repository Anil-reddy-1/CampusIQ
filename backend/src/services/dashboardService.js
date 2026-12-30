const pool = require('../config/db');
const calendarSyncService = require('./calendarSyncService');
const weakTopicService = require('./weakTopicService');
const { getClasses } = require('./studyPlanService');
const { addDays, classesOn, daysBetween, localNow, streaks } = require('./studyPlanner');
const { cacheKey, getCached, setCached } = require('../utils/cache');

const CACHE_TTL_SECONDS = 5 * 60;
const SCHEDULE_ITEMS = 6;

const query = async (sql, params) => (await pool.query(sql, params)).rows;

class DashboardService {
  async get(userId, timezone) {
    const { date: today, time: now } = localNow(timezone);
    const key = await cacheKey(userId, 'dashboard', [timezone, today]);
    let summary = await getCached(key);
    if (!summary) {
      summary = await this.summarise(userId, timezone, today, now);
      await setCached(key, summary, CACHE_TTL_SECONDS);
    }
    // These change in the background, so they are always read fresh.
    const [recentExtractions, calendar] = await Promise.all([
      this.recentExtractions(userId),
      calendarSyncService.summary(userId),
    ]);
    return { ...summary, recentExtractions, calendar };
  }

  async summarise(userId, timezone, today, now) {
    const [activity, schedule, upcoming, weakTopics, subjectPerformance] = await Promise.all([
      this.activity(userId, timezone, today),
      this.schedule(userId, today, now),
      this.upcoming(userId, timezone, today, now),
      weakTopicService.list(userId),
      this.subjectPerformance(userId),
    ]);

    const minutes = new Map(activity.map((a) => [a.day, a.minutes]));
    const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    const total = (from) => [...Array(7)].reduce((sum, _, i) => sum + (minutes.get(addDays(from, i)) || 0), 0);
    return {
      today,
      streak: streaks(activity.map((a) => a.day), today),
      week: {
        minutes: total(monday),
        lastWeekMinutes: total(addDays(monday, -7)),
        days: [...Array(7)].map((_, i) => {
          const date = addDays(monday, i);
          return { date, minutes: minutes.get(date) || 0, active: minutes.has(date) };
        }),
      },
      schedule,
      upcoming,
      weakTopics,
      subjectPerformance,
    };
  }

  /**
   * Days the student studied: a completed session, a quiz or a flashcard review.
   * A session counts on its scheduled day, or on the day it was ticked off if that was earlier.
   */
  activity(userId, timezone, today) {
    return query(
      `SELECT day::text, SUM(minutes)::int AS minutes FROM (
         SELECT LEAST(scheduled_date, (completed_at AT TIME ZONE $2)::date) AS day, duration_minutes AS minutes
         FROM study_sessions WHERE user_id = $1 AND completed_at IS NOT NULL
         UNION ALL SELECT (created_at AT TIME ZONE $2)::date, 0 FROM quiz_attempts WHERE user_id = $1
         UNION ALL SELECT (reviewed_at AT TIME ZONE $2)::date, 0 FROM flashcard_reviews WHERE user_id = $1
       ) a WHERE day <= $3 GROUP BY day ORDER BY day`,
      [userId, timezone, today]
    );
  }

  /** The next classes and planned study sessions within a week. */
  async schedule(userId, today, now) {
    const [classes, sessions] = await Promise.all([
      getClasses(userId),
      query(
        `SELECT scheduled_date::text AS date, to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS end,
                subject_name AS subject, topic
         FROM study_sessions
         WHERE user_id = $1 AND completed_at IS NULL AND scheduled_date BETWEEN $2 AND $2::date + 6`,
        [userId, today]
      ),
    ]);
    const items = sessions.map((s) => ({ ...s, kind: 'study' }));
    for (let i = 0; i < 7; i++) {
      const date = addDays(today, i);
      items.push(...classesOn(date, classes).map((c) => ({ ...c, kind: 'class', date })));
    }
    return items
      .filter((i) => `${i.date} ${i.end}` > `${today} ${now}`)
      .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`))
      .slice(0, SCHEDULE_ITEMS)
      .map((i) => ({
        kind: i.kind, date: i.date, startTime: i.start, endTime: i.end, title: i.subject,
        detail: i.topic || null, location: i.location || null,
      }));
  }

  /** Exams and deadlines still ahead, soonest first. */
  async upcoming(userId, timezone, today, now) {
    const rows = await query(
      `SELECT * FROM (
         SELECT DISTINCT ON (LOWER(subject_name), exam_date) id, 'exam' AS kind, subject_name AS title, NULL AS subject,
                exam_date::text AS date, to_char(start_time, 'HH24:MI') AS time
         FROM exam_schedule_entries
         WHERE user_id = $1 AND (exam_date > $3::date OR (exam_date = $3::date AND COALESCE(start_time, '23:59') >= $4::time))
         UNION ALL
         SELECT id, 'deadline', title, subject_name,
                to_char(due_date AT TIME ZONE $2, 'YYYY-MM-DD'), to_char(due_date AT TIME ZONE $2, 'HH24:MI')
         FROM deadline_records WHERE user_id = $1 AND due_date > NOW()
       ) u ORDER BY date, time NULLS LAST LIMIT 5`,
      [userId, timezone, today, now]
    );
    return rows.map((r) => ({ ...r, daysLeft: daysBetween(today, r.date) }));
  }

  /** Average of the latest five quizzes (as in weak topics) beside average exam marks, weakest first. */
  subjectPerformance(userId) {
    return query(
      `WITH quiz AS (
         SELECT key, MAX(name) AS name, AVG(percentage) AS score FROM (
           SELECT LOWER(TRIM(subject)) AS key, TRIM(subject) AS name, percentage,
                  ROW_NUMBER() OVER (PARTITION BY LOWER(TRIM(subject)) ORDER BY created_at DESC) AS n
           FROM quiz_attempts WHERE user_id = $1
         ) r WHERE n <= 5 GROUP BY key
       ), exam AS (
         SELECT LOWER(TRIM(subject_name)) AS key, MAX(TRIM(subject_name)) AS name, AVG(percentage) AS score
         FROM result_records WHERE user_id = $1 GROUP BY 1
       )
       SELECT COALESCE(exam.name, quiz.name) AS subject,
              ROUND(quiz.score)::int AS "quizAverage", ROUND(exam.score)::int AS "examAverage"
       FROM quiz FULL JOIN exam USING (key)
       ORDER BY LEAST(quiz.score, exam.score), 1 LIMIT 8`,
      [userId]
    );
  }

  recentExtractions(userId) {
    return query(
      `SELECT j.id, d.file_name AS "fileName", d.document_type AS "documentType", j.status, j.created_at AS "uploadedAt"
       FROM extraction_jobs j JOIN documents d ON d.id = j.document_id
       WHERE j.user_id = $1 ORDER BY j.created_at DESC LIMIT 3`,
      [userId]
    );
  }
}

module.exports = new DashboardService();
