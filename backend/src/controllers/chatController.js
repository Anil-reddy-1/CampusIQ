const Joi = require('joi');
const chatService = require('../services/chatService');
const { success } = require('../utils/response');
const { timezone } = require('../utils/timezone');

const messageSchema = Joi.object({
  message: Joi.string().trim().max(4000).required(),
  conversationId: Joi.string().uuid(),
  timezone,
});

async function sendMessage(req, res) {
  return success(res, { data: await chatService.sendMessage(req.user.id, req.body) });
}

async function getHistory(req, res) {
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const messages = await chatService.getHistory(req.user.id, req.query.conversationId, limit);
  return success(res, {
    data: {
      messages: messages.map((m) => ({
        id: m.id,
        conversationId: m.conversation_id,
        role: m.role,
        content: m.content,
        citations: m.citations,
        timestamp: m.created_at,
      })),
    },
  });
}

module.exports = { messageSchema, sendMessage, getHistory };
