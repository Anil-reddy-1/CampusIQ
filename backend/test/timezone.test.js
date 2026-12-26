const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers/app');
const { timezone } = require('../src/utils/timezone');

before(h.start);
after(h.stop);

test('every zone a browser can report becomes one Postgres knows', async () => {
  const { rows } = await h.query('SELECT name FROM pg_timezone_names');
  const known = new Set(rows.map((r) => r.name));
  const unknown = Intl.supportedValuesOf('timeZone').map((z) => timezone.validate(z).value).filter((z) => !known.has(z));
  assert.deepEqual(unknown, []);
});

test('students in India can load the dashboard and plan', async () => {
  const id = await h.addUser('asha');
  await h.query(`INSERT INTO deadline_records (user_id, title, due_date) VALUES ($1, 'Essay', NOW() + INTERVAL '5 days')`, [id]);
  assert.equal((await h.call('GET', '/analytics/dashboard?timezone=Asia/Calcutta', 'asha')).status, 200);
  assert.equal((await h.call('POST', '/plans/generate', 'asha', { timezone: 'Asia/Calcutta' })).status, 201);
});
