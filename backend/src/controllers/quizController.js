const Joi = require('joi');
const quizService = require('../services/quizService');
const { sourceFields } = require('../services/studyContent');
const { success, created } = require('../utils/response');

const generateSchema = Joi.object({
  ...sourceFields,
  difficulty: Joi.string().valid('easy', 'medium', 'hard').default('medium'),
  questionCount: Joi.number().integer().min(5).max(10).default(10),
}).or('documentId', 'topic');

const submitSchema = Joi.object({
  answers: Joi.array().unique('questionId').required().items(
    Joi.object({
      questionId: Joi.string().uuid().required(),
      selectedAnswer: Joi.number().integer().min(0).max(3).required(),
    })
  ),
});

const summary = (quiz) => ({
  id: quiz.id,
  title: quiz.title,
  subject: quiz.subject,
  difficulty: quiz.difficulty,
  questionCount: quiz.question_count ?? quiz.questions.length,
  status: quiz.submitted_at ? 'completed' : 'pending',
  score: quiz.score ?? null,
  percentage: quiz.percentage ?? null,
  createdAt: quiz.created_at,
  submittedAt: quiz.submitted_at || null,
});

const results = (quiz) =>
  quiz.questions.map((q) => {
    const selectedAnswer = quiz.answers[q.id] ?? null;
    return { questionId: q.id, questionText: q.questionText, options: q.options, selectedAnswer,
      correctAnswer: q.correctAnswer, isCorrect: selectedAnswer === q.correctAnswer, explanation: q.explanation };
  });

/** Correct answers and explanations appear only once the quiz is submitted. */
const detail = (quiz) => ({
  ...summary(quiz),
  questions: quiz.questions.map(({ id, questionText, options }) => ({ id, questionText, options })),
  ...(quiz.submitted_at && { results: results(quiz) }),
});

async function generate(req, res) {
  return created(res, { message: 'Quiz generated', data: detail(await quizService.generate(req.user.id, req.body)) });
}

async function list(req, res) {
  return success(res, { data: (await quizService.list(req.user.id)).map(summary) });
}

async function get(req, res) {
  return success(res, { data: detail(await quizService.get(req.user.id, req.params.id)) });
}

async function submit(req, res) {
  const { quiz, weakTopics } = await quizService.submit(req.user.id, req.params.id, req.body.answers);
  return success(res, { data: { ...detail(quiz), quizId: quiz.id, totalQuestions: quiz.questions.length, weakTopics } });
}

module.exports = { generateSchema, submitSchema, generate, list, get, submit };
