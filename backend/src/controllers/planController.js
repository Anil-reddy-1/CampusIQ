const Joi = require('joi');
const studyPlanService = require('../services/studyPlanService');
const { date, time } = require('../services/extractionSchemas');
const { timezone } = require('../utils/timezone');
const { success, created } = require('../utils/response');

const generateSchema = Joi.object({
  endDate: date.empty(''),
  hoursPerDay: Joi.number().integer().min(1).max(8).default(3),
  dayStart: time.default('08:00'),
  dayEnd: time.default('21:00'),
  timezone,
}).custom((value, helpers) => {
  const hours = (t) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;
  return hours(value.dayEnd) - hours(value.dayStart) >= 1
    ? value
    : helpers.message('The study window must be at least one hour long');
});

const sessionSchema = Joi.object({ completed: Joi.boolean().strict().required() });

const toSession = (s) => ({
  id: s.id, date: s.date, startTime: s.start, endTime: s.end, duration: s.duration_minutes,
  subject: s.subject_name, topic: s.topic, priority: s.priority, isWeak: s.is_weak_topic, completed: s.completed,
});

const toPlan = (plan) => plan && {
  id: plan.id,
  startDate: plan.start_date,
  endDate: plan.end_date,
  createdAt: plan.created_at,
  totalSessions: plan.sessions.length,
  completedSessions: plan.sessions.filter((s) => s.completed).length,
  sessions: plan.sessions.map(toSession),
  ...(plan.unscheduled && { unscheduled: plan.unscheduled }),
};

async function generate(req, res) {
  return created(res, { message: 'Study plan generated', data: toPlan(await studyPlanService.generate(req.user.id, req.body)) });
}

async function getCurrent(req, res) {
  return success(res, { data: toPlan(await studyPlanService.getCurrent(req.user.id)) });
}

async function updateSession(req, res) {
  return success(res, { data: toSession(await studyPlanService.setCompleted(req.user.id, req.params.sessionId, req.body.completed)) });
}

async function remove(req, res) {
  await studyPlanService.remove(req.user.id);
  return success(res, { message: 'Study plan deleted' });
}

module.exports = { generateSchema, sessionSchema, generate, getCurrent, updateSession, remove };
