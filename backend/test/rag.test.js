const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers/app');

before(async () => { await h.start(); await h.addUser('alice'); await h.addUser('bob'); });
after(h.stop);

const upload = (text, name, token = 'alice', type = 'text/plain') =>
  h.call('POST', '/documents/upload', token, h.form(Buffer.from(text), type, name));
const settled = (id, token = 'alice') => h.until(async () => {
  const { body } = await h.call('GET', `/documents/${id}/status`, token);
  return body.data.status !== 'processing' && body.data;
});
const search = (body, token = 'alice') => h.call('POST', '/documents/search/semantic', token, body);

test('a short note becomes ready and searchable, isolated per student', async () => {
  const r = await upload('Semaphores coordinate concurrent processes.', 'os.txt');
  assert.equal(r.status, 202);
  const doc = await settled(r.body.data.id);
  assert.equal(doc.status, 'ready');
  assert.equal(doc.chunkCount, 1);
  assert.equal(doc.fileType, 'txt');

  const b = await upload('Semaphores secret bob notes.', 'bob.txt', 'bob');
  await settled(b.body.data.id, 'bob');

  const s = await search({ query: 'semaphores' });
  assert.equal(s.status, 200);
  assert.deepEqual(s.body.data.results.map((x) => x.documentTitle), ['os']);
  assert.equal((await h.call('GET', `/documents/${r.body.data.id}/status`, 'bob')).status, 404);
  assert.equal((await h.call('DELETE', `/documents/${r.body.data.id}`, 'bob')).status, 404);
});

test('identical searches are cached; uploads and deletes invalidate', async () => {
  const n = h.gemini.embedCalls;
  await search({ query: 'cache me' });
  await search({ query: 'cache me' });
  assert.equal(h.gemini.embedCalls, n + 1);

  const id = (await upload('cache me cache me', 'fresh.txt')).body.data.id;
  await settled(id);
  assert.equal((await search({ query: 'cache me' })).body.data.results[0].documentTitle, 'fresh');
  assert.equal((await h.call('DELETE', `/documents/${id}`, 'alice')).status, 200);
  assert.ok(!(await search({ query: 'cache me' })).body.data.results.some((x) => x.documentTitle === 'fresh'));
});

test('empty or unreadable documents fail with a clear message', async () => {
  const e = await settled((await upload('   ', 'blank.txt')).body.data.id);
  assert.equal(e.status, 'failed');
  assert.match(e.errorMessage, /No readable text/);
});

test('bad input is rejected', async () => {
  assert.equal((await upload('x', 'a.png', 'alice', 'image/png')).status, 400);
  assert.equal((await upload('not a pdf', 'a.pdf', 'alice', 'application/pdf')).status, 400);
  assert.equal((await search({})).status, 400);
  assert.equal((await search({ query: 'x', topK: '1; DROP TABLE users' })).status, 400);
  assert.equal((await search({ query: 'x', documentIds: ['nope'] })).status, 400);
});
