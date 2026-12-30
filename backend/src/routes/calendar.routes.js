const express = require('express');
const Joi = require('joi');
const calendarSyncService = require('../services/calendarSyncService');
const { requireStudent } = require('../middleware/authMiddleware');
const rateLimit = require('../middleware/rateLimit');
const validate = require('../middleware/validate');
const { success } = require('../utils/response');
const { timezone } = require('../utils/timezone');

const router = express.Router();
router.use(requireStudent);

const callbackSchema = Joi.object({ code: Joi.string().max(2048).required(), state: Joi.string().max(256).required() });

router.get('/status', async (req, res) => success(res, { data: await calendarSyncService.status(req.user.id) }));

router.get('/connect', validate(Joi.object({ timezone }), 'query'), async (req, res) =>
  success(res, { data: { url: await calendarSyncService.startConnect(req.user.id, req.query.timezone) } }));

router.post('/callback', validate(callbackSchema), async (req, res) =>
  success(res, { message: 'Google Calendar connected', data: await calendarSyncService.finishConnect(req.user.id, req.body) }));

router.delete('/disconnect', async (req, res) =>
  success(res, { message: 'Calendar disconnected successfully', data: await calendarSyncService.disconnect(req.user.id) }));

router.post('/resync', rateLimit('calendar'), async (req, res) => success(res, { data: await calendarSyncService.resync(req.user.id) }));

module.exports = router;
