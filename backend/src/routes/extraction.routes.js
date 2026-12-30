const express = require('express');
const controller = require('../controllers/extractionController');
const { requireStudent } = require('../middleware/authMiddleware');
const rateLimit = require('../middleware/rateLimit');
const { uploadAcademicDocument } = require('../middleware/upload');

const router = express.Router();
router.use(requireStudent);

router.post('/upload', rateLimit('extraction'), uploadAcademicDocument, controller.uploadDocument);
router.get('/:jobId', controller.getJob);
router.post('/:jobId/confirm', controller.confirmExtraction);
router.post('/:jobId/reject', controller.rejectExtraction);

module.exports = router;
