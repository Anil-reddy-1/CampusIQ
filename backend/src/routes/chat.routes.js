const express = require('express');
const controller = require('../controllers/chatController');
const { requireStudent } = require('../middleware/authMiddleware');
const rateLimit = require('../middleware/rateLimit');
const validate = require('../middleware/validate');

const router = express.Router();
router.use(requireStudent);

router.post('/message', rateLimit('chat'), validate(controller.messageSchema), controller.sendMessage);
router.get('/history', controller.getHistory);

module.exports = router;
