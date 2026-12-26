const { randomInt, randomUUID } = require('crypto');
const Joi = require('joi');
const pool = require('../config/db');
const weakTopicService = require('./weakTopicService');
const { generatedFields, generateFromMaterials } = require('./studyContent');
const { BadRequestError, ConflictError, NotFoundError } = require('../utils/error');
const { invalidateUser } = require('../utils/cache');

const MIN_QUESTIONS = 5;
const sameText = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

const quizSchema = Joi.object({
  ...generatedFields,
  questions: Joi.array().min(MIN_QUESTIONS).required().items(
    Joi.object({
      question: Joi.string().trim().required(),
      options: Joi.array().items(Joi.string().trim()).length(4).unique(sameText).required(),
      correct_answer: Joi.number().integer().min(0).max(3).required(),
      explanation: Joi.string().trim().required(),
    })
  ),
});

const DIFFICULTY = {
  easy: 'recall of definitions and basic facts',
  medium: 'understanding and applying concepts',
  hard: 'analysis, comparison and multi-step reasoning',
};

/** Models favour certain positions for the right answer, so shuffle the options. */
function toStoredQuestion({ question, options, correct_answer: correct, explanation }) {
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    id: randomUUID(),
    questionText: question,
    options: order.map((i) => options[i]),
    correctAnswer: order.indexOf(correct),
    explanation,
  };
}

class QuizService {
  async generate(userId, { difficulty, questionCount, ...source }) {
    const task = `Write a multiple-choice quiz of exactly ${questionCount} questions for a college student.
Difficulty: ${difficulty} (${DIFFICULTY[difficulty]}).
Return JSON: {"title":"...","subject":"...","questions":[{"question":"...","options":["...","...","...","..."],"correct_answer":0,"explanation":"..."}]}
Each question has 4 different options and exactly one correct answer; correct_answer is its index from 0 to 3.
The explanation says why the right option is right and why the others are wrong. Options will be reordered, so refer to them by their content, never by letter or position. Do not use "all of the above" or "none of the above".`;

    const quiz = await generateFromMaterials(userId, source, task, quizSchema);
    const { rows } = await pool.query(
      `INSERT INTO quizzes (user_id, document_id, title, subject, difficulty, questions)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [userId, source.documentId || null, quiz.title, quiz.subject, difficulty,
        JSON.stringify(quiz.questions.slice(0, questionCount).map(toStoredQuestion))]
    );
    return rows[0];
  }

  async list(userId) {
    const { rows } = await pool.query(
      `SELECT q.id, q.title, q.subject, q.difficulty, q.created_at, jsonb_array_length(q.questions) AS question_count,
              a.score, a.percentage::float, a.created_at AS submitted_at
       FROM quizzes q LEFT JOIN quiz_attempts a ON a.quiz_id = q.id
       WHERE q.user_id = $1 ORDER BY q.created_at DESC LIMIT 200`,
      [userId]
    );
    return rows;
  }

  async get(userId, quizId) {
    const { rows } = await pool.query(
      `SELECT q.*, a.answers, a.score, a.percentage::float, a.created_at AS submitted_at
       FROM quizzes q LEFT JOIN quiz_attempts a ON a.quiz_id = q.id
       WHERE q.id = $1 AND q.user_id = $2`,
      [quizId, userId]
    );
    if (rows.length === 0) throw new NotFoundError(undefined, 'Quiz');
    return rows[0];
  }

  /** Score the only attempt at a quiz. Unanswered questions count as wrong. */
  async submit(userId, quizId, submitted) {
    const quiz = await this.get(userId, quizId);
    const ids = new Set(quiz.questions.map((q) => q.id));
    if (submitted.some((a) => !ids.has(a.questionId))) {
      throw new BadRequestError('An answer does not belong to this quiz.', 'UNKNOWN_QUESTION');
    }

    const answers = Object.fromEntries(submitted.map((a) => [a.questionId, a.selectedAnswer]));
    const total = quiz.questions.length;
    const score = quiz.questions.filter((q) => answers[q.id] === q.correctAnswer).length;
    const percentage = Math.round((score / total) * 10000) / 100;

    const client = await pool.connect();
    let attempt;
    let weakTopics;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO quiz_attempts (quiz_id, user_id, subject, answers, score, total_questions, percentage)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (quiz_id) DO NOTHING RETURNING created_at`,
        [quizId, userId, quiz.subject, JSON.stringify(answers), score, total, percentage]
      );
      if (rows.length === 0) throw new ConflictError('You have already submitted this quiz.');
      [attempt] = rows;
      weakTopics = await weakTopicService.recompute(client, userId);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    await invalidateUser(userId);
    return { quiz: { ...quiz, answers, score, percentage, submitted_at: attempt.created_at }, weakTopics };
  }
}

module.exports = new QuizService();
