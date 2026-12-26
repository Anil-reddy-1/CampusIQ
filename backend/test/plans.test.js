const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers/app');

let alice;
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const weekday = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const generate = (body = {}, token = 'alice') => h.call('POST', '/plans/generate', token, body);
const current = async (token = 'alice') => (await h.call('GET', '/plans/current', token)).body.data;
const tick = (id, completed, token = 'alice') => h.call('PATCH', `/plans/sessions/${id}`, token, { completed });
const dashboard = async (tz = 'UTC', token = 'alice') => (await h.call('GET', `/analytics/dashboard?timezone=${encodeURIComponent(tz)}`, token)).body.data;
const addExam = (subject, n, time = null) => h.query('INSERT INTO exam_schedule_entries (user_id, subject_name, exam_date, start_time) VALUES ($1,$2,$3,$4)', [alice, subject, day(n), time]);
const addClass = (subject, n, start, end) => h.query(
  `INSERT INTO timetable_entries (user_id, day_of_week, start_time, end_time, subject_name, location, semester_start_date, semester_end_date)
   VALUES ($1,$2,$3,$4,$5,'Room 1',$6,$7)`, [alice, weekday(n), start, end, subject, day(-30), day(60)]);
const { invalidateUser } = require('../src/utils/cache');

before(async () => {
  await h.start();
  alice = await h.addUser('alice'); await h.addUser('bob'); await h.addUser('boss', { role: 'admin' });
});
after(h.stop);
beforeEach(async () => {
  for (const t of ['study_sessions', 'study_plans', 'exam_schedule_entries', 'timetable_entries', 'deadline_records', 'weak_topics', 'result_records', 'quizzes', 'flashcard_decks', 'flashcard_reviews', 'documents']) await h.query(`DELETE FROM ${t}`);
  await invalidateUser(alice);
});

test('generates, stores and returns a plan around classes', async () => {
  await addExam('Operating Systems', 10); await addClass('Operating Systems', 1, '08:00', '12:00');
  const r = await generate({ hoursPerDay: 2 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const plan = await current();
  assert.equal(plan.id, r.body.data.id);
  assert.equal(plan.endDate, day(10));
  assert.equal(plan.totalSessions, plan.sessions.length);
  const tomorrow = plan.sessions.filter((s) => s.date === day(1));
  assert.equal(tomorrow.length, 2);
  assert.ok(tomorrow.every((s) => s.startTime >= '12:00'));
  assert.deepEqual(r.body.data.unscheduled, []);
});

test('explains when there is nothing to plan for, and rejects bad input', async () => {
  assert.equal(await current(), null);
  const none = await generate();
  assert.equal(none.status, 422); assert.equal(none.body.error.code, 'NOTHING_TO_PLAN');
  await addExam('OS', 5);
  for (const bad of [{ endDate: day(-2) }, { endDate: day(200) }, { hoursPerDay: 0 }, { dayStart: '20:00', dayEnd: '20:30' }, { endDate: '2026-02-31' }, { timezone: 'Mars/X' }]) {
    assert.equal((await generate(bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await generate({}, 'boss')).status, 403);
});

test('students only touch their own sessions', async () => {
  await addExam('OS', 5);
  const { sessions } = (await generate()).body.data;
  assert.equal((await tick(sessions[0].id, true, 'bob')).status, 404);
  assert.equal(await current('bob'), null);
  assert.equal((await h.call('DELETE', '/plans/current', 'bob')).status, 404);
  assert.equal((await tick(sessions[0].id, 'maybe')).status, 400);
});

test('completing a session updates the dashboard, and replanning or deleting keeps the hours', async () => {
  await addExam('OS', 5);
  assert.equal((await dashboard()).week.minutes, 0);
  const { sessions } = (await generate()).body.data;
  assert.equal((await tick(sessions[0].id, true)).status, 200);
  assert.equal((await current()).completedSessions, 1);
  let d = await dashboard();
  assert.equal(d.week.minutes, 60); assert.equal(d.streak.current, 1);
  assert.equal(d.week.days.find((x) => x.date === d.today).minutes, 60);

  const again = (await generate()).body.data;
  assert.equal(again.completedSessions, 0);
  assert.equal((await h.query('SELECT 1 FROM study_plans')).rowCount, 1);
  assert.equal((await dashboard()).week.minutes, 60);
  assert.equal((await h.call('DELETE', '/plans/current', 'alice')).status, 200);
  assert.equal((await dashboard()).week.minutes, 60);
  assert.equal(await current(), null);
});

test('unticking a session removes its hours', async () => {
  await addExam('OS', 5);
  const [s] = (await generate()).body.data.sessions;
  await tick(s.id, true); await tick(s.id, false);
  const d = await dashboard();
  assert.equal(d.week.minutes, 0); assert.equal(d.streak.current, 0);
});

test('simultaneous requests leave one plan', async () => {
  await addExam('OS', 5);
  const rs = await Promise.all([generate(), generate(), generate()]);
  assert.deepEqual(rs.map((r) => r.status), [201, 201, 201]);
  assert.equal((await h.query('SELECT 1 FROM study_plans')).rowCount, 1);
  const plan = await current();
  assert.equal((await h.query('SELECT 1 FROM study_sessions')).rowCount, plan.totalSessions);
});

test('a new student gets an empty dashboard, not sample data', async () => {
  const d = await dashboard();
  assert.deepEqual(d.streak, { current: 0, longest: 0 });
  for (const k of ['schedule', 'upcoming', 'weakTopics', 'recentExtractions', 'subjectPerformance']) assert.deepEqual(d[k], [], k);
  assert.equal(d.week.days.length, 7);
});

test('the dashboard combines schedule, deadlines, performance and extractions', async () => {
  await addClass('OS', 1, '09:00', '10:00'); await addClass('OS', 1, '09:00', '10:00');
  await addExam('OS', 3, '10:00'); await addExam('Old', -1);
  await h.query(`INSERT INTO deadline_records (user_id, title, due_date) VALUES ($1,'Essay',$2)`, [alice, `${day(2)}T12:00:00Z`]);
  await h.query(`INSERT INTO result_records (user_id, exam_label, subject_name, marks_obtained, max_marks) VALUES ($1,'Mid','os',30,50)`, [alice]);
  const q = await h.query(`INSERT INTO quizzes (user_id,title,subject,difficulty,questions) VALUES ($1,'Q','OS','easy','[]') RETURNING id`, [alice]);
  await h.query(`INSERT INTO quiz_attempts (quiz_id,user_id,subject,answers,score,total_questions,percentage) VALUES ($1,$2,'OS','{}',4,5,80)`, [q.rows[0].id, alice]);
  const doc = await h.query(`INSERT INTO documents (user_id,file_name,file_size,mime_type,cloudinary_url,document_type) VALUES ($1,'mid.png',1,'image/png','u','result') RETURNING id`, [alice]);
  await dashboard();
  await h.query(`INSERT INTO extraction_jobs (document_id,user_id,status) VALUES ($1,$2,'needs_review')`, [doc.rows[0].id, alice]);
  await invalidateUser(alice);
  const d = await dashboard();
  assert.deepEqual(d.upcoming.map((u) => [u.kind, u.title, u.daysLeft]), [['deadline', 'Essay', 2], ['exam', 'OS', 3]]);
  assert.deepEqual(d.schedule.map((s) => [s.kind, s.title, s.date, s.startTime, s.location]), [['class', 'OS', day(1), '09:00', 'Room 1']]);
  assert.deepEqual(d.subjectPerformance, [{ subject: 'os', quizAverage: 80, examAverage: 60 }]);
  assert.deepEqual(d.recentExtractions.map((e) => [e.fileName, e.documentType, e.status]), [['mid.png', 'result', 'needs_review']]);
  assert.equal(d.streak.current, 1);
  assert.equal(await dashboard('UTC', 'boss'), undefined);
});

test('caches the dashboard, except extraction status', async () => {
  await dashboard();
  await addExam('Hidden until refresh', 3);
  const doc = await h.query(`INSERT INTO documents (user_id,file_name,file_size,mime_type,cloudinary_url,document_type) VALUES ($1,'a.png',1,'image/png','u','result') RETURNING id`, [alice]);
  await h.query(`INSERT INTO extraction_jobs (document_id,user_id,status) VALUES ($1,$2,'processing')`, [doc.rows[0].id, alice]);
  const d = await dashboard();
  assert.equal(d.upcoming.length, 0);
  assert.equal(d.recentExtractions.length, 1);
  await invalidateUser(alice);
  assert.equal((await dashboard()).upcoming.length, 1);
});

test('reviewing a flashcard counts towards the streak, even on earlier days and after deletion', async () => {
  const deck = await h.query(`INSERT INTO flashcard_decks (user_id,title,subject) VALUES ($1,'D','OS') RETURNING id`, [alice]);
  const card = await h.query(`INSERT INTO flashcards (deck_id,position,front,back) VALUES ($1,1,'f','b') RETURNING id`, [deck.rows[0].id]);
  const review = () => h.call('POST', `/flashcards/${deck.rows[0].id}/cards/${card.rows[0].id}/review`, 'alice', { outcome: 'hard' });
  await dashboard();
  await review();
  assert.equal((await dashboard()).streak.current, 1);
  await h.query(`UPDATE flashcard_reviews SET reviewed_at = NOW() - INTERVAL '1 day'`);
  await review();
  await h.call('DELETE', `/flashcards/${deck.rows[0].id}`, 'alice');
  await invalidateUser(alice);
  assert.equal((await dashboard()).streak.current, 2);
});

test('days follow the student timezone', async () => {
  const [a, b] = [await dashboard('Pacific/Kiritimati'), await dashboard('Etc/GMT+12')];
  assert.notEqual(a.today, b.today);
  assert.equal((await h.call('GET', '/analytics/dashboard?timezone=Nope', 'alice')).status, 400);
});

test('chat can read the study plan', async () => {
  await addExam('OS', 5); await generate();
  const seen = [];
  h.gemini.generateChatTurn = async ({ contents }) => {
    seen.push(JSON.stringify(contents));
    return seen.length === 1
      ? { role: 'model', parts: [{ functionCall: { name: 'get_study_plan', args: {} } }] }
      : { role: 'model', parts: [{ text: 'Here is your plan.' }] };
  };
  const r = await h.call('POST', '/chat/message', 'alice', { message: 'my study plan?' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(seen[1], /Revise for the exam/);
});
