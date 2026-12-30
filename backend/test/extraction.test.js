const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const h = require('./helpers/app');

const TT = {
  confidence: 'high',
  entries: [{ day_of_week: 'Monday', start_time: '9:00', end_time: '10:00', subject_name: 'Maths', location: 'R1' }],
};
const TT_CONFIRM = { ...TT, semester_start_date: '2026-08-01', semester_end_date: '2026-12-15' };
let alice;

before(async () => {
  await h.start();
  alice = await h.addUser('alice');
  await h.addUser('bob');
  await h.addUser('boss', { role: 'admin' });
  await h.addUser('gone', { active: false });
});
after(h.stop);
beforeEach(() => {
  h.gemini.extractData = async () => structuredClone(TT);
  h.gemini.classifyDocument = async () => ({ type: 'timetable', confidence: 0.95 });
});

const upload = (fields, token = 'alice') =>
  h.call('POST', '/extraction/upload', token, h.form(h.PNG, 'image/png', 'a.png', fields));
const settled = (id) => h.until(async () => {
  const { body } = await h.call('GET', `/extraction/${id}`, 'alice');
  return ['needs_review', 'failed'].includes(body.data.status) && body.data;
});
async function reviewed(type = 'timetable') {
  const { body } = await upload({ documentType: type });
  await settled(body.data.id);
  return body.data.id;
}

test('access: missing/bad token 401, unverified, suspended and admin 403', async () => {
  assert.equal((await upload({}, null)).status, 401);
  assert.equal((await upload({}, 'bad')).status, 401);
  assert.equal((await upload({}, 'alice:unverified')).status, 403);
  assert.equal((await upload({}, 'gone')).status, 403);
  assert.equal((await upload({}, 'boss')).status, 403);
});

test('upload returns 202 with a job that reaches needs_review, and cleans its temp file', async () => {
  const r = await upload({ documentType: 'timetable' });
  assert.equal(r.status, 202);
  assert.equal(r.body.data.status, 'pending');
  const job = await settled(r.body.data.id);
  assert.equal(job.status, 'needs_review');
  assert.equal(job.documentType, 'timetable');
  assert.equal(job.confidence, 'high');
  assert.equal(job.rawExtraction.entries[0].start_time, '09:00');
  // Other test files share this folder, so wait for it to clear rather than expect it empty now.
  await h.until(() => !fs.readdirSync(path.join(__dirname, '../uploads')).some((f) => f.endsWith('.png')));
});

test('auto-detects type; low confidence asks for a type and stores nothing', async () => {
  const ok = await upload({});
  assert.equal(ok.body.data.documentType, 'timetable');
  await settled(ok.body.data.id);

  h.gemini.classifyDocument = async () => ({ type: 'result', confidence: 0.4 });
  const before = (await h.query('SELECT count(*) FROM documents')).rows[0].count;
  const r = await upload({});
  assert.equal(r.status, 200);
  assert.equal(r.body.data.needsManualClassification, true);
  assert.equal(r.body.data.detectedType, 'result');
  assert.equal((await h.query('SELECT count(*) FROM documents')).rows[0].count, before);
});

test('rejects missing file, bad type, wrong format, spoofed content and oversize images', async () => {
  assert.equal((await h.call('POST', '/extraction/upload', 'alice', new FormData())).status, 400);
  assert.equal((await upload({ documentType: 'nonsense' })).status, 400);
  const send = (b, t, n) => h.call('POST', '/extraction/upload', 'alice', h.form(b, t, n, { documentType: 'result' }));
  assert.equal((await send(Buffer.from('hi'), 'text/plain', 'a.txt')).status, 400);
  assert.equal((await send(Buffer.from('<html>'), 'image/png', 'a.png')).status, 400);
  assert.equal((await send(Buffer.concat([h.PNG, Buffer.alloc(10 * 1024 * 1024)]), 'image/png', 'a.png')).status, 413);
});

test('retries once on invalid output, downgrading confidence; fails after two attempts', async () => {
  let n = 0;
  h.gemini.extractData = async () => (n++ === 0 ? { entries: [{ day_of_week: 'Mon' }] } : structuredClone(TT));
  let job = await settled((await upload({ documentType: 'timetable' })).body.data.id);
  assert.equal(job.status, 'needs_review');
  assert.equal(job.confidence, 'medium');
  assert.equal(n, 2);

  n = 0;
  h.gemini.extractData = async () => { n++; throw new Error('secret upstream detail'); };
  job = await settled((await upload({ documentType: 'timetable' })).body.data.id);
  assert.equal(job.status, 'failed');
  assert.equal(n, 2);
  assert.doesNotMatch(job.error, /secret/);
});

test('confirm persists edited data once only', async () => {
  const id = await reviewed();
  const edited = structuredClone(TT_CONFIRM);
  edited.entries[0].subject_name = 'Edited Maths';
  const r = await h.call('POST', `/extraction/${id}/confirm`, 'alice', edited);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.createdRecords, 1);
  const { rows } = await h.query('SELECT subject_name, semester_end_date::text d FROM timetable_entries WHERE extraction_job_id=$1', [id]);
  assert.deepEqual(rows, [{ subject_name: 'Edited Maths', d: '2026-12-15' }]);
  assert.equal((await h.call('POST', `/extraction/${id}/confirm`, 'alice', edited)).status, 409);
  assert.equal((await h.call('POST', `/extraction/${id}/reject`, 'alice')).status, 409);
});

test('confirm validates input and writes nothing when invalid', async () => {
  const id = await reviewed();
  const bad = [
    {}, { ...TT },
    { ...TT_CONFIRM, semester_end_date: '2026-01-01' },
    { ...TT_CONFIRM, semester_end_date: '2026-13-45' },
    { ...TT_CONFIRM, entries: [] },
    { ...TT_CONFIRM, entries: [{ ...TT.entries[0], end_time: '08:00' }] },
  ];
  for (const b of bad) assert.equal((await h.call('POST', `/extraction/${id}/confirm`, 'alice', b)).status, 400, JSON.stringify(b));
  assert.equal((await h.query('SELECT 1 FROM timetable_entries WHERE extraction_job_id=$1', [id])).rowCount, 0);
  assert.equal((await h.call('GET', `/extraction/${id}`, 'alice')).body.data.status, 'needs_review');
});

test("another student's job is invisible", async () => {
  const id = await reviewed();
  assert.equal((await h.call('GET', `/extraction/${id}`, 'bob')).status, 404);
  assert.equal((await h.call('POST', `/extraction/${id}/confirm`, 'bob', TT_CONFIRM)).status, 404);
  assert.equal((await h.call('POST', `/extraction/${id}/reject`, 'bob')).status, 404);
  assert.equal((await h.call('GET', '/extraction/not-a-uuid', 'alice')).status, 400);
});

test('rejected job can still be confirmed through manual entry', async () => {
  const id = await reviewed();
  assert.equal((await h.call('POST', `/extraction/${id}/reject`, 'alice')).status, 200);
  assert.equal((await h.call('GET', `/extraction/${id}`, 'alice')).body.data.status, 'failed');
  assert.equal((await h.call('POST', `/extraction/${id}/confirm`, 'alice', TT_CONFIRM)).status, 200);
});

test('results, exam schedules and deadlines persist', async () => {
  const cases = [
    ['result', { exam_label: 'Sem 1', subjects: [{ subject_name: 'OS', marks_obtained: 42, max_marks: 50 }] },
      'SELECT percentage::float v FROM result_records', 84],
    ['exam_schedule', { exams: [{ subject_name: 'DB', exam_date: '2026-11-14', start_time: '10:00' }] },
      'SELECT exam_date::text v FROM exam_schedule_entries', '2026-11-14'],
    ['deadline', { deadlines: [{ title: 'A2', due_date: '2026-09-20T18:29:00.000Z', type: 'assignment' }] },
      `SELECT to_char(due_date AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI') v FROM deadline_records`, '2026-09-20 18:29'],
  ];
  for (const [type, data, sql, expected] of cases) {
    h.gemini.extractData = async () => structuredClone({ ...data, confidence: 'low' });
    const id = await reviewed(type);
    const r = await h.call('POST', `/extraction/${id}/confirm`, 'alice', data);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await h.query(`${sql} WHERE user_id=$1`, [alice])).rows[0].v, expected);
  }
});

test('a deadline time printed without a time zone is passed on as printed, wherever the server runs', () => {
  const { extractionSchemas, VALIDATE_OPTIONS } = require('../src/services/extractionSchemas');
  const read = (due_date) => {
    const { error, value } = extractionSchemas.deadline.validate({ deadlines: [{ title: 'Essay', due_date }] }, VALIDATE_OPTIONS);
    return error ? 'invalid' : value.deadlines[0].due_date;
  };
  // Converting here would use the server's time zone, not the student's.
  assert.equal(read('2027-02-20T17:00:00'), '2027-02-20T17:00:00');
  assert.equal(read('2027-02-20T17:00:00+05:30'), '2027-02-20T17:00:00+05:30');
  assert.equal(read('20 Feb'), 'invalid');
});

test('shared slots reach the review with every option; confirming saves teachers but not the choices', async () => {
  const option = (choice, subject_name, teacher) => ({
    day_of_week: 'Tuesday', start_time: '9:10', end_time: '10:10', subject_name, teacher, group: 'PE-II', choice,
  });
  const entries = [option('CSY', 'Cyber Security', 'Ms. K'), option('DAS', 'Data Analysis', null)];
  h.gemini.extractData = async () => ({ confidence: 'high', entries: [...entries, { ...TT.entries[0], group: null, choice: '' }] });
  const job = await settled((await upload({ documentType: 'timetable' })).body.data.id);
  assert.equal(job.status, 'needs_review');
  const read = job.rawExtraction.entries;
  assert.deepEqual(read.map((e) => [e.group, e.choice]), [['PE-II', 'CSY'], ['PE-II', 'DAS'], [undefined, undefined]]);
  assert.equal(read[0].teacher, 'Ms. K');

  const r = await h.call('POST', `/extraction/${job.id}/confirm`, 'alice', { ...TT_CONFIRM, entries: [read[0], TT.entries[0]] });
  assert.equal(r.status, 200);
  const { rows } = await h.query('SELECT subject_name, teacher FROM timetable_entries WHERE extraction_job_id=$1 ORDER BY subject_name', [job.id]);
  assert.deepEqual(rows, [{ subject_name: 'Cyber Security', teacher: 'Ms. K' }, { subject_name: 'Maths', teacher: null }]);
  const saved = (await h.call('GET', `/extraction/${job.id}`, 'alice')).body.data.rawExtraction.entries[0];
  assert.ok(!('group' in saved) && !('choice' in saved));
});

test('codes are replaced from the legend, and left alone when it does not list them', async () => {
  const entry = (subject_name, teacher) => ({ ...TT.entries[0], subject_name, teacher });
  h.gemini.extractData = async () => ({
    confidence: 'high',
    subjects: { CCV: 'Cloud Computing', CDN: ' ' },
    teachers: { CMA: 'Dr. Rao', KSA: 'Ms. Nair' },
    entries: [entry('CCV', 'cma, KSA'), entry('MPI', 'KSA'), entry('CDN', null), entry('constructor', 'VTK')],
  });
  const job = await settled((await upload({ documentType: 'timetable' })).body.data.id);
  assert.deepEqual(job.rawExtraction.entries.map((e) => [e.subject_name, e.teacher]), [
    ['Cloud Computing', 'Dr. Rao, Ms. Nair'], ['MPI', 'Ms. Nair'], ['CDN', undefined], ['constructor', 'VTK'],
  ]);
});

test('a group without a choice is not accepted from the model', async () => {
  h.gemini.extractData = async () => ({ confidence: 'high', entries: [{ ...TT.entries[0], group: 'PE-II' }] });
  assert.equal((await settled((await upload({ documentType: 'timetable' })).body.data.id)).status, 'failed');
});
