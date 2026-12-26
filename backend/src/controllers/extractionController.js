const extractionService = require('../services/extractionService');
const { success } = require('../utils/response');

const toJob = (job) => ({
  id: job.id,
  status: job.status,
  documentType: job.document_type,
  sourceFilePath: job.cloudinary_url,
  confidence: job.confidence_level || null,
  rawExtraction: job.extracted_data || null,
  error: job.error_message || null,
  createdAt: job.created_at,
});

async function uploadDocument(req, res) {
  const result = await extractionService.uploadDocument(req.user.id, req.file, req.body.documentType);
  if (result.needsManualClassification) {
    return success(res, { message: 'Please choose the document type', data: result });
  }
  return success(res, {
    message: 'Document uploaded successfully',
    statusCode: 202,
    data: { ...toJob(result.job), needsManualClassification: false },
  });
}

async function getJob(req, res) {
  return success(res, { data: toJob(await extractionService.getJob(req.params.jobId, req.user.id)) });
}

async function confirmExtraction(req, res) {
  const { createdRecords, calendarSyncTriggered } = await extractionService.confirmExtraction(req.params.jobId, req.user.id, req.body);
  return success(res, {
    message: 'Extraction confirmed successfully',
    data: { extractionJobId: req.params.jobId, createdRecords, calendarSyncTriggered },
  });
}

async function rejectExtraction(req, res) {
  await extractionService.rejectExtraction(req.params.jobId, req.user.id);
  return success(res, { message: 'Extraction rejected' });
}

module.exports = { uploadDocument, getJob, confirmExtraction, rejectExtraction };
