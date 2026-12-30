const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers/app');

const deck = (n) => ({ title: 'Paging', subject: 'OS', cards: Array.from({ length: n }, (_, i) => ({ front: `F${i}`, back: `B${i}` })) });
let docId;
const generate = (body, token = 'alice') => h.call('POST', '/flashcards/generate', token, { cardCount: 10, ...body });
const make = async () => (await generate({ documentId: docId })).body.data;
const review = (d, c, outcome, token = 'alice') => h.call('POST', `/flashcards/${d}/cards/${c}/review`, token, { outcome });

before(async () => {
  await h.start(); await h.addUser('alice'); await h.addUser('bob');
  docId = await h.addDocument('alice', 'Paging divides memory into frames.');
});
after(h.stop);
beforeEach(() => { h.gemini.generateStudyContent = async () => deck(12); });

test('generates a deck trimmed to the requested size, all cards due', async () => {
  const r = await generate({ documentId: docId });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.data.cards.length, 10);
  assert.deepEqual([r.body.data.cards[0].front, r.body.data.cards[0].back], ['F0', 'B0']);
  const [d] = (await h.call('GET', '/flashcards', 'alice')).body.data;
  assert.deepEqual([d.title, d.subject, d.cardCount, d.cardsToReview, d.masteredCards, d.lastReviewedAt], ['Paging', 'OS', 10, 10, 0, null]);
});

test('too few cards is a failure', async () => {
  h.gemini.generateStudyContent = async () => deck(9);
  assert.equal((await generate({ documentId: docId })).status, 503);
});

test('schedules easy, medium and hard at 7, 3 and 1 days', async () => {
  const d = await make();
  for (const [i, outcome, days] of [[0, 'easy', 7], [1, 'medium', 3], [2, 'hard', 1]]) {
    const r = await review(d.id, d.cards[i].id, outcome);
    assert.equal(r.status, 200);
    const gap = (new Date(r.body.data.nextReviewDate) - Date.now()) / 864e5;
    assert.ok(Math.abs(gap - days) < 0.01, `${outcome}: ${gap}`);
  }
  const got = (await h.call('GET', `/flashcards/${d.id}`, 'alice')).body.data;
  assert.equal(got.cardCount, 10); assert.equal(got.cardsToReview, 7); assert.equal(got.masteredCards, 1);
  assert.ok(got.lastReviewedAt);
  assert.equal(got.cards.filter((c) => c.due).length, 7);
});

test('validates input and isolates students', async () => {
  assert.equal((await generate({})).status, 400);
  assert.equal((await generate({ topic: 'x', cardCount: 21 })).status, 400);
  const d = await make();
  assert.equal((await review(d.id, d.cards[0].id, 'again')).status, 400);
  assert.equal((await review(d.id, d.cards[0].id, 'easy', 'bob')).status, 404);
  assert.equal((await h.call('GET', `/flashcards/${d.id}`, 'bob')).status, 404);
  assert.equal((await h.call('DELETE', `/flashcards/${d.id}`, 'bob')).status, 404);
  assert.deepEqual((await h.call('GET', '/flashcards', 'bob')).body.data, []);
  assert.equal((await h.call('DELETE', `/flashcards/${d.id}`, 'alice')).status, 200);
  assert.equal((await h.call('GET', `/flashcards/${d.id}`, 'alice')).status, 404);
});
