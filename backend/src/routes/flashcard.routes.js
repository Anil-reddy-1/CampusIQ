const express = require('express');
const controller = require('../controllers/flashcardController');
const { requireStudent } = require('../middleware/authMiddleware');
const rateLimit = require('../middleware/rateLimit');
const validate = require('../middleware/validate');

const router = express.Router();
router.use(requireStudent);

router.post('/generate', rateLimit('generate'), validate(controller.generateSchema), controller.generate);
router.get('/', controller.list);
router.get('/:deckId', controller.get);
router.post('/:deckId/cards/:cardId/review', validate(controller.reviewSchema), controller.review);
router.delete('/:deckId', controller.remove);

module.exports = router;
