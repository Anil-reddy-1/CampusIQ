const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chunkPages, countTokens } = require('../src/services/chunkingService');

const words = (n, p = 'w') => Array.from({ length: n }, (_, i) => `${p}${i}`).join(' ');

test('short text yields one chunk and blank text none', () => {
  assert.deepEqual(chunkPages([{ page: 3, text: 'hello world.' }]).map((c) => [c.content, c.pageReference]), [['hello world.', 3]]);
  assert.deepEqual(chunkPages([{ page: 1, text: ' \n ' }]), []);
});

test('unpunctuated text respects the 800-token ceiling, overlaps by 100 and loses nothing', () => {
  const chunks = chunkPages([{ page: null, text: words(3000) }]);
  for (const c of chunks) assert.ok(c.tokenCount <= 800);
  for (const c of chunks.slice(0, -1)) assert.ok(c.tokenCount >= 500);
  const tail = chunks[0].content.split(' ').slice(-75).join(' ');
  assert.ok(chunks[1].content.startsWith(tail));
  assert.equal(countTokens(tail), 100);
  assert.equal(new Set(chunks.flatMap((c) => c.content.split(' '))).size, 3000);
});

test('chunks prefer to end at a sentence', () => {
  const text = `${words(500)}. ${words(500, 'x')}`;
  assert.ok(chunkPages([{ page: 1, text }])[0].content.endsWith('w499.'));
});

test('each chunk cites the page it starts on', () => {
  const chunks = chunkPages([{ page: 1, text: words(600, 'a') }, { page: 2, text: words(600, 'b') }, { page: 3, text: words(600, 'c') }]);
  assert.equal(chunks[0].pageReference, 1);
  assert.equal(chunks.at(-1).pageReference, 3);
});
