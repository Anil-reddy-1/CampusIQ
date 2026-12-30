const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const path = require('path');
const h = require('./helpers/app');

const src = (p) => path.join(__dirname, '../src', p);
const TERM = { semester_start_date: '2027-01-04', semester_end_date: '2027-05-01' };
const CLASS = { day_of_week: 'Monday', start_time: '09:00', end_time: '10:00', subject_name: 'Maths' };
let ids;

before(async () => {
  await h.start();
  ids = {};
  for (const uid of ['ann', 'ben', 'cat', 'dan']) ids[uid] = await h.addUser(uid);
  ids.boss = await h.addUser('boss', { role: 'admin' });
  ids.gone = await h.addUser('gone', { active: false });
});
after(h.stop);

async function review(raw, documentType, uid = 'ann') {
  h.gemini.extractData = async () => structuredClone(raw);
  const { body } = await h.call('POST', '/extraction/upload', uid, h.form(h.PNG, 'image/png', 'a.png', { documentType }));
  return h.until(async () => {
    const job = (await h.call('GET', `/extraction/${body.data.id}`, uid)).body.data;
    return ['needs_review', 'failed'].includes(job.status) && job;
  });
}

test('a full timetable, well over 2 KB, can be confirmed', async () => {
  const job = await review({ confidence: 'high', entries: [CLASS] }, 'timetable');
  const entries = Array.from({ length: 40 }, (_, i) => ({ ...CLASS, subject_name: `Subject number ${i}`, teacher: 'Dr. Somebody Long' }));
  const r = await h.call('POST', `/extraction/${job.id}/confirm`, 'ann', { ...TERM, entries });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.createdRecords, 40);
});

test('logs hold no tokens, one-time codes, bodies or query strings', async () => {
  for (const NODE_ENV of ['development', 'production']) {
    const child = spawn(process.execPath, ['-e', `
      const { requestLogger } = require(${JSON.stringify(src('middleware/requestLogger.js'))});
      const logger = require(${JSON.stringify(src('utils/logger.js'))});
      const req = { method: 'POST', originalUrl: '/api/x?q=SECRET1', url: '/api/x?q=SECRET1', query: { q: 'SECRET1' },
        headers: { host: 'visible-host', authorization: 'Bearer SECRET2', cookie: 'SECRET3' }, body: { code: 'SECRET4', message: 'SECRET5' } };
      const res = { statusCode: 200, end() {}, getHeader() {} };
      requestLogger(req, res, () => {});
      res.end();
      logger.info('meta', { token: 'SECRET6', headers: { authorization: 'SECRET7' }, body: { state: 'SECRET8' }, kept: 'visible-meta' });
    `], { env: { ...process.env, NODE_ENV, LOG_LEVEL: 'debug' } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    await once(child, 'close');
    assert.match(out, /visible-host/);
    assert.match(out, /visible-meta/);
    assert.match(out, /\/api\/x/);
    assert.doesNotMatch(out, /SECRET/);
  }
});

test('many plans generated at once do not exhaust the connection pool', async () => {
  await h.query(`INSERT INTO exam_schedule_entries (user_id, subject_name, exam_date) VALUES ($1, 'Physics', CURRENT_DATE + 10)`, [ids.ben]);
  const results = await Promise.all(Array.from({ length: 25 }, () => h.call('POST', '/plans/generate', 'ben', {
    hoursPerDay: 2, dayStart: '08:00', dayEnd: '21:00', timezone: 'Asia/Kolkata',
  })));
  assert.deepEqual([...new Set(results.map((r) => r.status))], [201], JSON.stringify(results[0].body));
});

test('losing an idle database connection does not end the process', async () => {
  const pool = require(src('config/db.js'));
  assert.ok(pool.listenerCount('error') > 0);
});

test('admin rights and suspension come from the database', async () => {
  assert.equal((await h.call('GET', '/users', 'boss')).status, 200);
  assert.equal((await h.call('GET', '/users', 'ann')).status, 403);
  assert.equal((await h.call('GET', '/users/ann', 'boss')).status, 200);
  assert.equal((await h.call('GET', '/users/ann', 'ann')).status, 200);
  assert.equal((await h.call('GET', '/users/ben', 'ann')).status, 403);
  for (const [method, url, body] of [['GET', '/users/gone'], ['PUT', '/users/gone', { name: 'New Name' }], ['GET', '/users/me'], ['POST', '/users/sync']]) {
    const r = await h.call(method, url, 'gone', body);
    assert.equal(r.status, 403, `${method} ${url}`);
    assert.equal(r.body.error.code, 'ACCOUNT_SUSPENDED');
  }
  // A first sign-in has no profile yet.
  assert.equal((await h.call('POST', '/users/sync', 'newcomer')).status, 200);
});

test("a provider's failure is not passed on to the client", async () => {
  const original = h.gemini.generateEmbedding;
  h.gemini.generateEmbedding = async () => { throw Object.assign(new Error('provider detail'), { status: 401 }); };
  const r = await h.call('POST', '/documents/search/semantic', 'ann', { query: 'x' });
  h.gemini.generateEmbedding = original;
  assert.equal(r.status, 503);
  assert.doesNotMatch(JSON.stringify(r.body), /provider detail/);
});

test('a result with one unreadable mark still reaches the review, at low confidence', async () => {
  const job = await review({ confidence: 'high', exam_label: null, subjects: [
    { subject_name: 'Maths', marks_obtained: 40, max_marks: 50 }, { subject_name: 'Physics', marks_obtained: 'AB', max_marks: 50 },
  ] }, 'result');
  assert.equal(job.status, 'needs_review');
  assert.equal(job.confidence, 'low');
  assert.deepEqual(job.rawExtraction.subjects, [
    { subject_name: 'Maths', marks_obtained: 40, max_marks: 50 }, { subject_name: 'Physics', max_marks: 50 },
  ]);
  // Saving stays strict.
  assert.equal((await h.call('POST', `/extraction/${job.id}/confirm`, 'ann', job.rawExtraction)).status, 400);
  assert.equal((await review({ confidence: 'high', exam_label: 'x', subjects: [{ marks_obtained: 'AB' }] }, 'result')).status, 'failed');
});

test('marks far above the maximum are explained', async () => {
  const job = await review({ confidence: 'high', exam_label: 'Mid', subjects: [{ subject_name: 'Maths', marks_obtained: 5, max_marks: 10 }] }, 'result');
  const r = await h.call('POST', `/extraction/${job.id}/confirm`, 'ann', { exam_label: 'Mid', subjects: [{ subject_name: 'Maths', marks_obtained: 50, max_marks: 5 }] });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'VALIDATION_ERROR');
});

test('file names keep their letters', async () => {
  const { body } = await h.call('POST', '/documents/upload', 'cat', h.form(Buffer.from('hello there'), 'text/plain', 'résumé नोट्स.txt'));
  assert.equal(body.data.title, 'résumé नोट्स');
});

test('a document that is too long is refused before any paid call', async () => {
  const calls = h.gemini.embedCalls;
  const batch = h.gemini.generateEmbeddingsBatch;
  let embedded = 0;
  h.gemini.generateEmbeddingsBatch = async (t) => { if (t[0].startsWith('word')) embedded += t.length; return batch(t); };
  const { body } = await h.call('POST', '/documents/upload', 'cat', h.form(Buffer.from('word '.repeat(900000)), 'text/plain', 'big.txt'));
  const doc = await h.until(async () => {
    const d = (await h.call('GET', `/documents/${body.data.id}/status`, 'cat')).body.data;
    return d.status !== 'processing' && d;
  }, 20000);
  h.gemini.generateEmbeddingsBatch = batch;
  assert.equal(doc.status, 'failed');
  assert.match(doc.errorMessage, /too long/i);
  assert.equal(embedded, 0);
  assert.equal(h.gemini.embedCalls, calls);
});

test('AI routes are limited per student', async () => {
  process.env.RATE_LIMITS = 'on';
  try {
    h.gemini.generateChatTurn = async () => ({ role: 'model', parts: [{ text: 'hi' }] });
    const send = (uid) => h.call('POST', '/chat/message', uid, { message: 'hello', timezone: 'Asia/Kolkata' });
    const results = await Promise.all(Array.from({ length: 30 }, () => send('dan')));
    const limited = results.filter((r) => r.status === 429);
    assert.equal(limited.length, 10);
    assert.equal(limited[0].body.error.code, 'TOO_MANY_REQUESTS');
    assert.equal((await send('ann')).status, 200);
  } finally {
    process.env.RATE_LIMITS = 'off';
  }
});
