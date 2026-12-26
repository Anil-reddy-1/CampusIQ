const express = require('express');
const controller = require('../controllers/quizController');
const { requireStudent } = require('../middleware/authMiddleware');
const rateLimit = require('../middleware/rateLimit');
const validate = require('../middleware/validate');

const router = express.Router();
router.use(requireStudent);

router.post('/generate', rateLimit('generate'), validate(controller.generateSchema), controller.generate);
router.get('/', controller.list);
router.get('/:id', controller.get);
router.post('/:id/submit', validate(controller.submitSchema), controller.submit);

module.exports = router;
