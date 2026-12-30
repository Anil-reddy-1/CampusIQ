/**
 * Integration-test harness: real Express app, Postgres (pgvector) and Redis,
 * with Firebase, Cloudinary and Gemini replaced at their config modules.
 * Each test file gets its own Postgres schema, so files can run in parallel.
 */
const path = require('path');
const { Client } = require('pg');

const DB_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:test@127.0.0.1:55432/campusiq_test';
const REDIS_URL = process.env.TEST_REDIS_URI || 'redis://127.0.0.1:56379';
const schema = `t_${process.pid}`;

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';
process.env.DB_SSL = 'false';
process.env.RATE_LIMITS = 'off';
process.env.DATABASE_URL = `${DB_URL}?options=${encodeURIComponent(`-c search_path=${schema},public`)}`;
process.env.REDIS_URI = REDIS_URL;

const src = (p) => path.join(__dirname, '../../src', p);
function stub(modulePath, exports) {
  const id = require.resolve(src(modulePath));
  require.cache[id] = { id, filename: id, loaded: true, exports };
  return exports;
}

// Tokens look like "uid", "uid:unverified"
stub('config/firebase.js', {
  getAuth: () => ({
    verifyIdToken: async (token) => {
      if (token === 'bad') throw Object.assign(new Error('bad'), { code: 'auth/invalid-id-token' });
      const [uid, flag] = token.split(':');
      return { uid, email: `${uid}@test.dev`, email_verified: flag !== 'unverified', name: uid };
    },
  }),
});

const cloudinary = stub('config/cloudinary.js', {
  uploads: [],
  deleted: [],
  uploadToCloudinary: async (file, opts) => {
    cloudinary.uploads.push({ file, opts });
    return { url: 'https://files.test/doc', publicId: `pid-${cloudinary.uploads.length}`, resourceType: opts.resource_type === 'raw' ? 'raw' : 'image' };
  },
  deleteFromCloudinary: async (id, type) => { cloudinary.deleted.push({ id, type }); },
});

// Deterministic bag-of-words embedding: texts sharing words are similar.
function fakeEmbedding(text) {
  const v = new Array(768).fill(0.0001);
  for (const w of text.toLowerCase().match(/[a-z]+/g) || []) {
    let h = 7;
    for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 768;
    v[h] += 1;
  }
  return v;
}

// Tests replace these properties; the stub looks them up on every call.
const gemini = {
  extractData: async () => { throw new Error('extractData not stubbed'); },
  classifyDocument: async () => ({ type: 'timetable', confidence: 0.95 }),
  embedCalls: 0,
  generateEmbedding: async (t) => { gemini.embedCalls++; return fakeEmbedding(t); },
  generateEmbeddingsBatch: async (ts) => ts.map(fakeEmbedding),
  generateStudyContent: async () => { throw new Error('generateStudyContent not stubbed'); },
  generateChatTurn: async () => { throw new Error('generateChatTurn not stubbed'); },
};
stub('config/gemini.js', Object.fromEntries(
  Object.keys(gemini).filter((k) => typeof gemini[k] === 'function').map((k) => [k, (...a) => gemini[k](...a)])
));

let server;
let base;
let pool;
let redis;

async function start() {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  // Serialise: concurrent CREATE EXTENSION calls race on pg_extension.
  await c.query('SELECT pg_advisory_lock(42)');
  await c.query('CREATE EXTENSION IF NOT EXISTS vector SCHEMA public');
  await c.query('CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA public');
  await c.query(`CREATE SCHEMA ${schema}`);
  await c.end();

  pool = require(src('config/db.js'));
  redis = require(src('config/redis.js'));
  await redis.connectRedis();
  await require(src('models/createTables.js')).initializeTables();
  const app = require(src('index.js'));
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
}

async function stop() {
  if (server) await new Promise((r) => { server.closeAllConnections(); server.close(r); });
  await redis?.disconnectRedis();
  await pool?.query(`DROP SCHEMA ${schema} CASCADE`);
  await pool?.end();
}

async function addUser(uid, { role = 'student', active = true } = {}) {
  const { rows } = await pool.query(
    'INSERT INTO users (firebase_uid, email, name, role, is_active) VALUES ($1,$2,$1,$3,$4) RETURNING id',
    [uid, `${uid}@test.dev`, role, active]
  );
  return rows[0].id;
}

async function call(method, url, token, body) {
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers, body: payload });
  return { status: res.status, body: await res.json() };
}

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
function form(buffer, type, name, fields = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  f.append('file', new Blob([buffer], { type }), name);
  return f;
}

async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 40));
  }
}

async function addDocument(token, text, name = 'notes.txt') {
  const up = await call('POST', '/documents/upload', token, form(Buffer.from(text), 'text/plain', name));
  const { id } = up.body.data;
  await until(async () => (await call('GET', `/documents/${id}/status`, token)).body.data.status === 'ready');
  return id;
}

module.exports = { addDocument, start, stop, addUser, call, form, until, PNG, gemini, cloudinary, query: (...a) => pool.query(...a) };
