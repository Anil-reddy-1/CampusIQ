const Joi = require('joi');
const pool = require('../config/db');
const { generatedFields, generateFromMaterials } = require('./studyContent');
const { NotFoundError } = require('../utils/error');
const { invalidateUser } = require('../utils/cache');

const MIN_CARDS = 10;
const INTERVAL_DAYS = { easy: 7, medium: 3, hard: 1 };

const deckSchema = Joi.object({
  ...generatedFields,
  cards: Joi.array().min(MIN_CARDS).required().items(
    Joi.object({ front: Joi.string().trim().required(), back: Joi.string().trim().required() })
  ),
});

const DECKS = `
  SELECT d.id, d.title, d.subject, d.created_at, COUNT(c.id)::int AS card_count,
         COUNT(*) FILTER (WHERE c.next_review_date <= NOW())::int AS cards_to_review,
         COUNT(*) FILTER (WHERE c.review_outcome = 'easy')::int AS mastered_cards,
         MAX(c.last_reviewed_at) AS last_reviewed_at
  FROM flashcard_decks d JOIN flashcards c ON c.deck_id = d.id
  WHERE d.user_id = $1`;

class FlashcardService {
  async generate(userId, { cardCount, ...source }) {
    const task = `Write exactly ${cardCount} flashcards for a college student to memorise.
Return JSON: {"title":"...","subject":"...","cards":[{"front":"...","back":"..."}]}
Each front is one clear question or term. Each back is a complete answer in one to three sentences. Do not repeat cards.`;

    const deck = await generateFromMaterials(userId, source, task, deckSchema);
    const { rows } = await pool.query(
      `WITH deck AS (
         INSERT INTO flashcard_decks (user_id, document_id, title, subject) VALUES ($1, $2, $3, $4) RETURNING id
       ), cards AS (
         INSERT INTO flashcards (deck_id, position, front, back)
         SELECT deck.id, c.position, c.front, c.back
         FROM deck, unnest($5::text[], $6::text[]) WITH ORDINALITY AS c(front, back, position)
       )
       SELECT id FROM deck`,
      [userId, source.documentId || null, deck.title, deck.subject,
        ...['front', 'back'].map((side) => deck.cards.slice(0, cardCount).map((c) => c[side]))]
    );
    return this.get(userId, rows[0].id);
  }

  async list(userId) {
    const { rows } = await pool.query(`${DECKS} GROUP BY d.id ORDER BY d.created_at DESC`, [userId]);
    return rows;
  }

  async get(userId, deckId) {
    const { rows } = await pool.query(`${DECKS} AND d.id = $2 GROUP BY d.id`, [userId, deckId]);
    if (rows.length === 0) throw new NotFoundError(undefined, 'Flashcard deck');
    const cards = await pool.query(
      `SELECT *, next_review_date <= NOW() AS due FROM flashcards WHERE deck_id = $1 ORDER BY position`,
      [deckId]
    );
    return { ...rows[0], cards: cards.rows };
  }

  async review(userId, deckId, cardId, outcome) {
    const { rows } = await pool.query(
      `WITH reviewed AS (
         UPDATE flashcards c
         SET review_outcome = $4, last_reviewed_at = NOW(), next_review_date = NOW() + make_interval(days => $5)
         FROM flashcard_decks d
         WHERE c.id = $1 AND c.deck_id = $2 AND d.id = c.deck_id AND d.user_id = $3
         RETURNING c.id, c.review_outcome, c.next_review_date
       ), logged AS (
         INSERT INTO flashcard_reviews (user_id) SELECT $3 FROM reviewed
       )
       SELECT * FROM reviewed`,
      [cardId, deckId, userId, outcome, INTERVAL_DAYS[outcome]]
    );
    if (rows.length === 0) throw new NotFoundError(undefined, 'Flashcard');
    await invalidateUser(userId);
    return rows[0];
  }

  async remove(userId, deckId) {
    const { rowCount } = await pool.query('DELETE FROM flashcard_decks WHERE id = $1 AND user_id = $2', [deckId, userId]);
    if (rowCount === 0) throw new NotFoundError(undefined, 'Flashcard deck');
  }
}

module.exports = new FlashcardService();
