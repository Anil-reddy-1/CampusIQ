const express = require('express');
const controller = require('../controllers/planController');
const { requireStudent } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

const router = express.Router();
router.use(requireStudent);

router.post('/generate', validate(controller.generateSchema), controller.generate);
router.get('/current', controller.getCurrent);
router.delete('/current', controller.remove);
router.patch('/sessions/:sessionId', validate(controller.sessionSchema), controller.updateSession);

module.exports = router;
