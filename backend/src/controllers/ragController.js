const Joi = require('joi');
const ragService = require('../services/ragService');
const { success } = require('../utils/response');

const searchSchema = Joi.object({
  query: Joi.string().trim().max(1000).required(),
  topK: Joi.number().integer().min(1).max(20).default(5),
  documentIds: Joi.array().items(Joi.string().uuid()).max(100),
});

const toDocument = (doc) => ({
  id: doc.id,
  title: doc.title,
  fileType: doc.file_type,
  status: doc.status,
  chunkCount: doc.chunk_count,
  errorMessage: doc.error_message,
  uploadedAt: doc.created_at,
});

async function uploadDocument(req, res) {
  const document = await ragService.uploadDocument(req.user.id, req.file, req.body.title);
  return success(res, { message: 'Document uploaded successfully', statusCode: 202, data: toDocument(document) });
}

async function listDocuments(req, res) {
  const documents = await ragService.listDocuments(req.user.id, req.query.status);
  return success(res, { data: documents.map(toDocument) });
}

async function getDocumentStatus(req, res) {
  return success(res, { data: toDocument(await ragService.getDocument(req.params.id, req.user.id)) });
}

async function deleteDocument(req, res) {
  await ragService.deleteDocument(req.params.id, req.user.id);
  return success(res, { message: 'Document deleted successfully' });
}

async function semanticSearch(req, res) {
  const { query, topK, documentIds } = req.body;
  return success(res, { data: { results: await ragService.semanticSearch(req.user.id, query, topK, documentIds) } });
}

module.exports = { searchSchema, uploadDocument, listDocuments, getDocumentStatus, deleteDocument, semanticSearch };
