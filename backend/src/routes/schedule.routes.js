const express = require('express');
const Joi = require('joi');
const scheduleService = require('../services/scheduleService');
const { DAYS, date, time } = require('../services/extractionSchemas');
const { requireStudent } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const { created, success } = require('../utils/response');

const name = Joi.string().trim().max(255);
const clearable = (schema) => schema.empty('').allow(null);

const SCHEMAS = {
  timetable: Joi.object({
    dayOfWeek: Joi.string().valid(...DAYS).insensitive(),
    startTime: time,
    endTime: time,
    subjectName: name,
    teacher: clearable(name),
    location: clearable(name),
    semesterStartDate: date,
    semesterEndDate: date,
  }),
  exams: Joi.object({ subjectName: name, examDate: date, startTime: clearable(time), location: clearable(name) }),
  deadlines: Joi.object({
    title: name,
    dueDate: Joi.string().isoDate().raw(),
    subjectName: clearable(name),
    type: clearable(Joi.string().valid('assignment', 'project', 'exam', 'other')),
    description: clearable(Joi.string().max(5000)),
  }),
};

const REQUIRED = {
  timetable: ['dayOfWeek', 'startTime', 'endTime', 'subjectName', 'semesterStartDate', 'semesterEndDate'],
  exams: ['subjectName', 'examDate'],
  deadlines: ['title', 'dueDate'],
};

const termParams = Joi.object({ start: date.required(), end: date.required() });
const termSchema = Joi.object({ semesterStartDate: date.required(), semesterEndDate: date.required() });

/** List, add, edit and delete one kind of saved record: timetable, exams or deadlines. */
function scheduleRoutes(kind) {
  const router = express.Router();
  router.use(requireStudent);
  router.get('/', async (req, res) => success(res, { data: await scheduleService.list(kind, req.user.id) }));
  router.post('/', validate(SCHEMAS[kind].fork(REQUIRED[kind], (field) => field.required())), async (req, res) =>
    created(res, { message: 'Entry added', data: await scheduleService.create(kind, req.user.id, req.body) }));
  router.patch('/:id', validate(SCHEMAS[kind].min(1)), async (req, res) =>
    success(res, { data: await scheduleService.update(kind, req.user.id, req.params.id, req.body) }));
  router.delete('/:id', async (req, res) =>
    success(res, { message: 'Entry deleted', data: await scheduleService.remove(kind, req.user.id, req.params.id) }));
  if (kind === 'timetable') {
    router.route('/terms/:start/:end')
      .all(validate(termParams, 'params'))
      .patch(validate(termSchema), async (req, res) =>
        success(res, { data: await scheduleService.updateTerm(req.user.id, req.params, req.body) }))
      .delete(async (req, res) =>
        success(res, { message: 'Timetable deleted', data: await scheduleService.removeTerm(req.user.id, req.params) }));
  }
  return router;
}

module.exports = scheduleRoutes;
