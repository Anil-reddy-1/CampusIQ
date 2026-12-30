const express = require('express');
const Joi = require('joi');
const dashboardService = require('../services/dashboardService');
const weakTopicService = require('../services/weakTopicService');
const { requireStudent } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const { success } = require('../utils/response');
const { timezone } = require('../utils/timezone');

const router = express.Router();
router.use(requireStudent);

router.get('/dashboard', validate(Joi.object({ timezone }), 'query'), async (req, res) =>
  success(res, { data: await dashboardService.get(req.user.id, req.query.timezone) }));
router.get('/weak-topics', async (req, res) => success(res, { data: await weakTopicService.list(req.user.id) }));

module.exports = router;
