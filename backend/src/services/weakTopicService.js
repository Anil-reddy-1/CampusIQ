const pool = require('../config/db');

const QUIZ_THRESHOLD = 60;
const RESULT_THRESHOLD = 50;
const MIN_QUIZZES = 3;
// Judge quizzes on recent form, so a subject clears once the student improves.
const RECENT_QUIZZES = 5;

class WeakTopicService {
  /**
   * Re-evaluate every subject for a student, inside the caller's transaction.
   * A subject is weak when recent quizzes OR exam marks are below their threshold.
   * Severity uses both signals (60% quizzes, 40% marks). Names match ignoring case.
   */
  async recompute(client, userId) {
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('weak_topics:' || $1, 0))`, [userId]);
    const { rows } = await client.query(
      `WITH ranked AS (
         SELECT LOWER(TRIM(subject)) AS key, TRIM(subject) AS name, percentage,
                ROW_NUMBER() OVER (PARTITION BY LOWER(TRIM(subject)) ORDER BY created_at DESC) AS n
         FROM quiz_attempts WHERE user_id = $1
       ), quiz AS (
         SELECT key, MAX(name) AS name, AVG(percentage) AS score
         FROM ranked WHERE n <= $5 GROUP BY key HAVING COUNT(*) >= $4
       ), result AS (
         SELECT LOWER(TRIM(subject_name)) AS key, MAX(TRIM(subject_name)) AS name, AVG(percentage) AS score
         FROM result_records WHERE user_id = $1 GROUP BY 1
       ), scored AS (
         SELECT COALESCE(result.name, quiz.name) AS name, quiz.score AS quiz, result.score AS result,
                COALESCE(quiz.score * 0.6 + result.score * 0.4, quiz.score, result.score) AS combined
         FROM quiz FULL JOIN result USING (key)
       ), weak AS (
         SELECT * FROM scored WHERE quiz < $2 OR result < $3
       ), cleared AS (
         DELETE FROM weak_topics
         WHERE user_id = $1 AND LOWER(subject_name) NOT IN (SELECT LOWER(name) FROM weak)
       )
       INSERT INTO weak_topics (user_id, subject_name, severity, detection_source, quiz_accuracy, result_percentage, combined_score)
       SELECT $1, name,
              CASE WHEN combined < 40 THEN 'high' WHEN combined < 60 THEN 'medium' ELSE 'low' END,
              CASE WHEN quiz IS NULL THEN 'result' WHEN result IS NULL THEN 'quiz' ELSE 'combined' END,
              quiz, result, combined
       FROM weak
       ON CONFLICT (user_id, LOWER(subject_name)) DO UPDATE SET
         subject_name = EXCLUDED.subject_name, severity = EXCLUDED.severity,
         detection_source = EXCLUDED.detection_source, quiz_accuracy = EXCLUDED.quiz_accuracy,
         result_percentage = EXCLUDED.result_percentage, combined_score = EXCLUDED.combined_score, updated_at = NOW()
       RETURNING subject_name`,
      [userId, QUIZ_THRESHOLD, RESULT_THRESHOLD, MIN_QUIZZES, RECENT_QUIZZES]
    );
    return rows.map((r) => r.subject_name);
  }

  async list(userId, db = pool) {
    const { rows } = await db.query(
      `SELECT subject_name AS subject, severity, detection_source AS source, quiz_accuracy::float AS "quizAccuracy",
              result_percentage::float AS "resultPercentage", combined_score::float AS score
       FROM weak_topics WHERE user_id = $1 ORDER BY combined_score, subject_name`,
      [userId]
    );
    return rows;
  }
}

module.exports = new WeakTopicService();
