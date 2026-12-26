const Joi = require('joi');
const flashcardService = require('../services/flashcardService');
const { sourceFields } = require('../services/studyContent');
const { success, created } = require('../utils/response');

const generateSchema = Joi.object({
  ...sourceFields,
  cardCount: Joi.number().integer().min(10).max(20).default(15),
}).or('documentId', 'topic');

const reviewSchema = Joi.object({ outcome: Joi.string().valid('easy', 'medium', 'hard').required() });

const toDeck = (deck) => ({
  id: deck.id,
  title: deck.title,
  subject: deck.subject,
  cardCount: deck.card_count,
  cardsToReview: deck.cards_to_review,
  masteredCards: deck.mastered_cards,
  createdAt: deck.created_at,
  lastReviewedAt: deck.last_reviewed_at,
  ...(deck.cards && {
    cards: deck.cards.map((c) => ({
      id: c.id, front: c.front, back: c.back, due: c.due, outcome: c.review_outcome, nextReviewDate: c.next_review_date,
    })),
  }),
});

async function generate(req, res) {
  return created(res, { message: 'Flashcards generated', data: toDeck(await flashcardService.generate(req.user.id, req.body)) });
}

async function list(req, res) {
  return success(res, { data: (await flashcardService.list(req.user.id)).map(toDeck) });
}

async function get(req, res) {
  return success(res, { data: toDeck(await flashcardService.get(req.user.id, req.params.deckId)) });
}

async function review(req, res) {
  const { deckId, cardId } = req.params;
  const card = await flashcardService.review(req.user.id, deckId, cardId, req.body.outcome);
  return success(res, { data: { cardId: card.id, outcome: card.review_outcome, nextReviewDate: card.next_review_date } });
}

async function remove(req, res) {
  await flashcardService.remove(req.user.id, req.params.deckId);
  return success(res, { message: 'Flashcard deck deleted' });
}

module.exports = { generateSchema, reviewSchema, generate, list, get, review, remove };
