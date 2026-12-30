const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers/app');

before(h.start);
after(h.stop);

test('simultaneous first sign-ins all succeed and create one account', async () => {
  for (let round = 0; round < 8; round++) {
    const rs = await Promise.all([1, 2, 3, 4].map(() => h.call('POST', '/users/sync', `new${round}`)));
    assert.deepEqual(rs.map((r) => r.status), [200, 200, 200, 200]);
    assert.equal(new Set(rs.map((r) => r.body.data.id)).size, 1);
  }
});

test('an email that belongs to another account is still refused', async () => {
  await h.query(`INSERT INTO users (firebase_uid, email, name) VALUES ('other', 'taken@test.dev', 'x')`);
  assert.equal((await h.call('POST', '/users/sync', 'taken')).status, 409);
});
