const express = require('express');
const controller = require('../controllers/ragController');
const { requireStudent } = require('../middleware/authMiddleware');
const rateLimit = require('../middleware/rateLimit');
const { uploadStudyMaterial } = require('../middleware/upload');
const validate = require('../middleware/validate');

const router = express.Router();
router.use(requireStudent);

router.post('/upload', rateLimit('documents'), uploadStudyMaterial, controller.uploadDocument);
router.post('/search/semantic', rateLimit('search'), validate(controller.searchSchema), controller.semanticSearch);
router.get('/', controller.listDocuments);
router.get('/:id/status', controller.getDocumentStatus);
router.delete('/:id', controller.deleteDocument);

module.exports = router;
