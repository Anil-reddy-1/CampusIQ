const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers/app');

const say = (text) => ({ role: 'model', parts: [{ text }] });
const useTool = (name, args = {}) => ({ role: 'model', parts: [{ functionCall: { name, args }, thoughtSignature: 'sig' }] });
const send = (body, token = 'alice') => h.call('POST', '/chat/message', token, body);

function script(...turns) {
  const calls = [];
  h.gemini.generateChatTurn = async (req) => { calls.push(structuredClone(req)); return turns[calls.length - 1]; };
  return calls;
}

before(async () => {
  await h.start();
  const alice = await h.addUser('alice');
  const bob = await h.addUser('bob');
  await h.addUser('boss', { role: 'admin' });
  for (const [u, s] of [[alice, 'Maths'], [bob, 'BobOnly']]) {
    await h.query(`INSERT INTO timetable_entries (user_id, day_of_week, start_time, end_time, subject_name, semester_start_date, semester_end_date)
      VALUES ($1,'Monday','09:00','10:00',$2,'2026-08-01','2026-12-15')`, [u, s]);
    await h.query(`INSERT INTO exam_schedule_entries (user_id, subject_name, exam_date) VALUES ($1,$2,'2099-11-14')`, [u, s]);
  }
  const up = await h.call('POST', '/documents/upload', 'alice', h.form(Buffer.from('Paging divides memory into frames.'), 'text/plain', 'os.txt'));
  await h.until(async () => (await h.call('GET', `/documents/${up.body.data.id}/status`, 'alice')).body.data.status === 'ready');
});
after(h.stop);

test('runs tools for the signed-in student only and threads the conversation', async () => {
  const calls = script(useTool('get_timetable'), useTool('get_exam_schedule'), say('Maths at 9.'), say('Yes.'));
  const r = await send({ message: 'What is on Monday?' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.response, 'Maths at 9.');
  assert.deepEqual(r.body.data.toolsUsed, ['get_timetable', 'get_exam_schedule']);
  const seen = JSON.stringify(calls[2].contents);
  assert.match(seen, /Maths/);
  assert.match(seen, /2099-11-14/);
  assert.doesNotMatch(seen, /BobOnly/);
  assert.match(seen, /thoughtSignature/);

  const { conversationId } = r.body.data;
  await send({ message: 'Sure?', conversationId });
  assert.deepEqual(calls[3].contents.map((c) => c.parts[0].text), ['What is on Monday?', 'Maths at 9.', 'Sure?']);

  const hist = await h.call('GET', `/chat/history?conversationId=${conversationId}`, 'alice');
  assert.deepEqual(hist.body.data.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.equal((await h.call('GET', '/chat/history', 'alice')).body.data.messages.length, 4);
});

test('returns only the sources the answer cites', async () => {
  script(useTool('vector_search', { query: 'paging memory' }), say('Paging uses frames [1]. Bogus [9].'));
  const c = (await send({ message: 'Explain paging' })).body.data;
  assert.equal(c.citations.length, 1);
  assert.equal(c.citations[0].documentTitle, 'os');
  script(useTool('vector_search', { query: 'x' }), say('That is not in your materials.'));
  assert.deepEqual((await send({ message: 'Explain zebras' })).body.data.citations, []);
});

test('identical first messages are cached until the student data changes', async () => {
  const calls = script(say('one'), say('two'));
  assert.equal((await send({ message: 'cached?' })).body.data.response, 'one');
  assert.equal((await send({ message: 'cached?' })).body.data.response, 'one');
  assert.equal(calls.length, 1);
  const up = await h.call('POST', '/documents/upload', 'alice', h.form(Buffer.from('new'), 'text/plain', 'n.txt'));
  await h.until(async () => (await h.call('GET', `/documents/${up.body.data.id}/status`, 'alice')).body.data.status === 'ready');
  assert.equal((await send({ message: 'cached?' })).body.data.response, 'two');
});

test('a failing model gives 503 and leaves no orphan message', async () => {
  h.gemini.generateChatTurn = async () => { throw new Error('upstream secret'); };
  const r = await send({ message: 'boom' });
  assert.equal(r.status, 503);
  assert.doesNotMatch(JSON.stringify(r.body), /secret/);
  assert.equal((await h.query(`SELECT 1 FROM chat_history WHERE content='boom'`)).rowCount, 0);
});

test('stops a model that never stops calling tools', async () => {
  let n = 0;
  h.gemini.generateChatTurn = async ({ allowTools }) => { n++; return allowTools ? useTool('get_results') : say('done'); };
  assert.equal((await send({ message: 'loop' })).body.data.response, 'done');
  assert.ok(n <= 6);
});

test('rejects bad input, foreign conversations and admins', async () => {
  const { conversationId } = (await (script(say('hi')), send({ message: 'mine' }))).body.data;
  assert.equal((await send({ message: 'x', conversationId }, 'bob')).status, 404);
  assert.deepEqual((await h.call('GET', `/chat/history?conversationId=${conversationId}`, 'bob')).body.data.messages, []);
  assert.equal((await send({ message: '  ' })).status, 400);
  assert.equal((await send({ message: 'x', conversationId: 'nope' })).status, 400);
  assert.equal((await send({ message: 'x', timezone: 'Mars/Base' })).status, 400);
  assert.equal((await send({ message: 'x' }, 'boss')).status, 403);
});
