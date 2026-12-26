const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const google = require('./helpers/google');
const h = require('./helpers/app');

let calendar;
let config;
let n = 0;
let me;
let uid;

before(async () => {
  await h.start();
  calendar = require('../src/services/calendarSyncService');
  config = require('../src/config/env');
  calendar.retryDelayMs = 1;
});
after(h.stop);
beforeEach(async () => {
  google.reset();
  uid = `cal${++n}`;
  me = await h.addUser(uid);
});

const TZ = 'Asia/Kolkata';
const get = (url, token = uid) => h.call('GET', url, token);
async function connect(token = uid) {
  const { body } = await h.call('GET', `/calendar/connect?timezone=${TZ}`, token);
  const state = new URL(body.data.url).searchParams.get('state');
  return h.call('POST', '/calendar/callback', token, { code: 'good-code', state });
}
async function confirm(type, data, token = uid) {
  h.gemini.extractData = async () => ({ confidence: 'high', ...data });
  const up = await h.call('POST', '/extraction/upload', token, h.form(h.PNG, 'image/png', 'a.png', { documentType: type }));
  const { id } = up.body.data;
  await h.until(async () => (await get(`/extraction/${id}`, token)).body.data.status === 'needs_review');
  return h.call('POST', `/extraction/${id}/confirm`, token, data);
}
const idle = (id = me) => calendar.idle(id);
const CLASS = { day_of_week: 'Wednesday', start_time: '09:00', end_time: '10:00', subject_name: 'Maths', location: 'R1' };
const TERM = { semester_start_date: '2027-01-04', semester_end_date: '2027-01-31' };
const timetable = (...entries) => confirm('timetable', { entries: entries.length ? entries : [CLASS], ...TERM });
const row = async (table) => (await h.query(`SELECT * FROM ${table} WHERE user_id = $1`, [me])).rows;

test('connect returns a consent URL with the narrow scope, offline access and a state', async () => {
  const r = await h.call('GET', `/calendar/connect?timezone=${TZ}`, uid);
  assert.equal(r.status, 200);
  const url = new URL(r.body.data.url);
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.searchParams.get('scope'), google.SCOPE);
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('prompt'), 'consent');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:5173/settings/calendar');
  assert.ok(url.searchParams.get('state').length >= 32);
  assert.equal((await h.call('GET', '/calendar/connect', null)).status, 401);
});

test('status explains when Google is not configured, and connecting is refused', async () => {
  const saved = config.google.clientId;
  config.google.clientId = undefined;
  try {
    assert.equal((await get('/calendar/status')).body.data.configured, false);
    const r = await h.call('GET', '/calendar/connect', uid);
    assert.equal(r.status, 503);
    assert.equal(r.body.error.code, 'CALENDAR_NOT_CONFIGURED');
  } finally {
    config.google.clientId = saved;
  }
});

test('callback creates the dedicated calendar and stores only encrypted tokens', async () => {
  const r = await connect();
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.status, 'active');
  const [cal] = google.calendars.values();
  assert.equal(cal.summary, 'CampusIQ Academic');
  assert.equal(cal.timeZone, TZ);
  const [c] = await row('calendar_connections');
  assert.equal(c.calendar_id, cal.id);
  assert.doesNotMatch(JSON.stringify(c), /access-|refresh-/);
  const cipher = require('../src/utils/tokenCipher');
  assert.match(cipher.decrypt(c.refresh_token_encrypted), /^refresh-/);
  assert.doesNotMatch(JSON.stringify((await get('/calendar/status')).body), /encrypted|token/i);
});

test('state works once, only for the student who started, and expires', async () => {
  const start = async () => new URL((await h.call('GET', '/calendar/connect', uid)).body.data.url).searchParams.get('state');
  const finish = (state, token = uid, code = 'good-code') => h.call('POST', '/calendar/callback', token, { code, state });
  const other = `${uid}x`;
  await h.addUser(other);

  const stolen = await finish(await start(), other);
  assert.equal(stolen.status, 400);
  assert.equal(stolen.body.error.code, 'CALENDAR_LINK_EXPIRED');

  const state = await start();
  assert.equal((await finish(state)).status, 200);
  assert.equal((await finish(state)).status, 400);

  const old = await start();
  await h.query(`UPDATE calendar_oauth_states SET expires_at = NOW() - INTERVAL '1 second'`);
  assert.equal((await finish(old)).status, 400);
  assert.equal((await finish(await start(), uid, 'bad-code')).status, 400);
});

test('refusing the calendar permission does not leave a connection', async () => {
  google.grantedScope = 'openid';
  const r = await connect();
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'CALENDAR_PERMISSION_MISSING');
  assert.equal((await row('calendar_connections')).length, 0);
});

test('confirming a timetable creates one weekly event per class', async () => {
  await connect();
  const r = await timetable();
  assert.equal(r.body.data.calendarSyncTriggered, true);
  await idle();
  const [e, ...rest] = google.events();
  assert.equal(rest.length, 0);
  assert.equal(e.summary, 'Maths');
  assert.equal(e.location, 'R1');
  // The first Wednesday on or after 4 January 2027, for the four Wednesdays of the term.
  assert.deepEqual(e.start, { dateTime: '2027-01-06T09:00:00', timeZone: TZ });
  assert.deepEqual(e.end, { dateTime: '2027-01-06T10:00:00', timeZone: TZ });
  assert.deepEqual(e.recurrence, ['RRULE:FREQ=WEEKLY;COUNT=4']);
  const [t] = await row('timetable_entries');
  assert.equal(t.calendar_event_id, e.id);
  const [log] = await row('calendar_sync_log');
  assert.deepEqual([log.action, log.status, log.source_table, log.source_id], ['created', 'success', 'timetable_entries', t.id]);
});

test('exams and deadlines become single events with reminders a day and an hour before', async () => {
  await connect();
  await confirm('exam_schedule', { exams: [
    { subject_name: 'Physics', exam_date: '2027-03-01', start_time: '23:00', location: 'Hall A' },
    { subject_name: 'Biology', exam_date: '2027-02-28' },
  ] });
  await confirm('deadline', { deadlines: [
    { title: 'Lab report', due_date: '2027-02-10T18:29:00Z', subject_name: 'Physics', type: 'assignment', description: 'Two pages' },
  ] });
  await idle();
  const by = (s) => google.events().find((e) => e.summary.includes(s));
  assert.equal(google.events().length, 3);

  assert.deepEqual(by('Physics').start, { dateTime: '2027-03-01T23:00:00', timeZone: TZ });
  assert.deepEqual(by('Physics').end, { dateTime: '2027-03-02T01:00:00', timeZone: TZ });
  assert.equal(by('Physics').location, 'Hall A');
  assert.deepEqual(by('Physics').reminders, { useDefault: false, overrides: [{ method: 'email', minutes: 1440 }, { method: 'popup', minutes: 60 }] });
  assert.deepEqual([by('Biology').start, by('Biology').end], [{ date: '2027-02-28' }, { date: '2027-03-01' }]);

  // Ends when it is due; reminders are counted from the due time, not the start of the block.
  const d = by('Lab report');
  assert.equal(d.end.dateTime, '2027-02-10T18:29:00.000Z');
  assert.equal(d.start.dateTime, '2027-02-10T17:59:00.000Z');
  assert.deepEqual(d.reminders.overrides.map((o) => o.minutes), [1410, 30]);
  assert.match(d.description, /Physics[\s\S]*Two pages/);
  assert.equal(d.recurrence, undefined);
});

test('entries confirmed before connecting are synced on connect; results never trigger a sync', async () => {
  const r = await timetable();
  assert.equal(r.body.data.calendarSyncTriggered, false);
  assert.equal(google.calls.length, 0);
  await connect();
  await idle();
  assert.equal(google.events().length, 1);
  const res = await confirm('result', { exam_label: 'Mid', subjects: [{ subject_name: 'Maths', marks_obtained: 4, max_marks: 5 }] });
  assert.equal(res.body.data.calendarSyncTriggered, false);
});

test('the same timetable confirmed twice makes one event, and nothing is sent when nothing changed', async () => {
  await connect();
  await timetable();
  await timetable();
  await idle();
  assert.equal(google.events().length, 1);
  const calls = google.calls.length;
  await calendar.sync(me);
  assert.equal(google.calls.length, calls);
  assert.equal((await get('/calendar/status')).body.data.pending, 0);
});

test('a class whose weekday never falls inside the term makes no event', async () => {
  await connect();
  await confirm('timetable', { entries: [CLASS], semester_start_date: '2027-01-07', semester_end_date: '2027-01-09' });
  await idle();
  assert.equal(google.events().length, 0);
  assert.equal((await get('/calendar/status')).body.data.pending, 0);
});

test('editing a class updates its event; deleting removes it', async () => {
  await connect();
  await timetable();
  await idle();
  const [item] = (await get('/timetable')).body.data;
  assert.equal(item.dayOfWeek, 'Wednesday');
  const patched = await h.call('PATCH', `/timetable/${item.id}`, uid, { startTime: '09:30', location: 'R9' });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.data.startTime, '09:30');
  assert.equal(patched.body.data.calendarSyncTriggered, true);
  await idle();
  const [e, ...rest] = google.events();
  assert.equal(rest.length, 0);
  assert.equal(e.start.dateTime, '2027-01-06T09:30:00');
  assert.equal(e.location, 'R9');
  assert.equal((await h.call('DELETE', `/timetable/${item.id}`, uid)).status, 200);
  await idle();
  assert.equal(google.events().length, 0);
  assert.deepEqual((await row('calendar_sync_log')).map((l) => `${l.action}:${l.status}`).sort(),
    ['created:success', 'deleted:success', 'updated:success']);
});

test('a class can have a teacher, which can be changed and cleared', async () => {
  const added = await h.call('POST', '/timetable', uid, {
    subjectName: 'Maths', dayOfWeek: 'Monday', startTime: '09:00', endTime: '10:00', teacher: 'Dr. Rao',
    semesterStartDate: '2027-01-04', semesterEndDate: '2027-01-31',
  });
  assert.equal(added.status, 201);
  assert.equal((await get('/timetable')).body.data[0].teacher, 'Dr. Rao');
  const patch = async (teacher) => (await h.call('PATCH', `/timetable/${added.body.data.id}`, uid, { teacher })).body.data.teacher;
  assert.equal(await patch('Ms. Devi'), 'Ms. Devi');
  assert.equal(await patch(null), null);
});

test('editing is validated against the whole entry and limited to the owner', async () => {
  await timetable();
  await confirm('deadline', { deadlines: [{ title: 'Essay', due_date: '2027-02-10T18:29:00Z' }] });
  await confirm('exam_schedule', { exams: [{ subject_name: 'Physics', exam_date: '2027-03-01', start_time: '10:00' }] });
  const [c] = (await get('/timetable')).body.data;
  const [d] = (await get('/deadlines')).body.data;
  const [x] = (await get('/exams')).body.data;
  assert.equal((await h.call('PATCH', `/timetable/${c.id}`, uid, { startTime: '11:00' })).status, 400);
  assert.equal((await h.call('PATCH', `/timetable/${c.id}`, uid, { semesterEndDate: '2020-01-01' })).status, 400);
  assert.equal((await h.call('PATCH', `/timetable/${c.id}`, uid, {})).status, 400);
  assert.equal((await h.call('PATCH', `/timetable/${c.id}`, uid, { subjectName: null })).status, 400);
  assert.equal((await h.call('PATCH', '/timetable/nonsense', uid, { startTime: '08:00' })).status, 400);
  const cleared = await h.call('PATCH', `/exams/${x.id}`, uid, { startTime: null });
  assert.equal(cleared.body.data.startTime, null);
  assert.equal((await h.call('PATCH', `/deadlines/${d.id}`, uid, { dueDate: '2027-02-11T18:29:00Z' })).body.data.dueDate, '2027-02-11T18:29:00.000Z');
  const other = `${uid}x`;
  await h.addUser(other);
  assert.equal((await get('/timetable', other)).body.data.length, 0);
  assert.equal((await h.call('PATCH', `/deadlines/${d.id}`, other, { title: 'x' })).status, 404);
  assert.equal((await h.call('DELETE', `/exams/${x.id}`, other)).status, 404);
  assert.equal((await h.call('DELETE', `/exams/${x.id}`, uid)).status, 200);
  assert.equal((await get('/exams')).body.data.length, 0);
});

test('a whole term can be moved or deleted at once, without touching other terms or students', async () => {
  await connect();
  await timetable(CLASS, { ...CLASS, day_of_week: 'Friday', subject_name: 'Art' });
  await confirm('timetable', { entries: [CLASS], semester_start_date: '2027-06-01', semester_end_date: '2027-06-30' });
  const other = `${uid}x`;
  await h.addUser(other);
  await confirm('timetable', { entries: [CLASS], ...TERM }, other);
  const term = '/timetable/terms/2027-01-04/2027-01-31';

  assert.equal((await h.call('PATCH', term, uid, { semesterStartDate: '2027-02-01', semesterEndDate: '2027-01-31' })).status, 400);
  assert.equal((await h.call('PATCH', term, uid, { semesterStartDate: '2027-01-04' })).status, 400);
  assert.equal((await h.call('PATCH', '/timetable/terms/nope/2027-01-31', uid, { semesterStartDate: '2027-01-04', semesterEndDate: '2027-01-17' })).status, 400);
  const moved = await h.call('PATCH', term, uid, { semesterStartDate: '2027-01-04', semesterEndDate: '2027-01-17' });
  assert.deepEqual(moved.body.data, { count: 2, calendarSyncTriggered: true });
  await idle();
  assert.deepEqual(google.events().map((e) => e.recurrence[0].split('COUNT=')[1]).sort(), ['2', '2', '5']);
  assert.equal((await h.call('PATCH', term, uid, { semesterStartDate: '2027-01-04', semesterEndDate: '2027-01-17' })).status, 404);

  const gone = await h.call('DELETE', '/timetable/terms/2027-01-04/2027-01-17', uid);
  assert.deepEqual(gone.body.data, { count: 2, calendarSyncTriggered: true });
  await idle();
  assert.equal(google.events().length, 1);
  assert.equal((await get('/timetable')).body.data.length, 1);
  assert.equal((await get('/timetable', other)).body.data.length, 1);
  assert.equal((await h.call('DELETE', '/exams/terms/2027-01-04/2027-01-17', uid)).status, 404);
});

test('classes, exams and deadlines can be added by hand and reach the calendar', async () => {
  await connect();
  const add = (kind, body) => h.call('POST', `/${kind}`, uid, body);
  const lecture = {
    subjectName: 'Maths', dayOfWeek: 'Wednesday', startTime: '09:00', endTime: '10:00', location: null,
    semesterStartDate: '2027-01-04', semesterEndDate: '2027-01-31',
  };
  const c = await add('timetable', lecture);
  assert.equal(c.status, 201, JSON.stringify(c.body));
  assert.equal(c.body.data.startTime, '09:00');
  assert.equal(c.body.data.calendarSyncTriggered, true);
  assert.equal((await add('exams', { subjectName: 'Physics', examDate: '2027-03-01' })).body.data.startTime, null);
  assert.equal((await add('deadlines', { title: 'Essay', dueDate: '2027-02-10T18:29:00Z', type: 'project' })).body.data.type, 'project');
  await idle();
  assert.deepEqual(google.events().map((e) => e.summary).sort(), ['Essay', 'Exam: Physics', 'Maths']);

  assert.equal((await add('timetable', { ...lecture, endTime: '08:00' })).status, 400);
  assert.equal((await add('timetable', { ...lecture, semesterEndDate: '2027-01-01' })).status, 400);
  const { semesterStartDate, ...incomplete } = lecture;
  assert.equal((await add('timetable', incomplete)).status, 400);
  assert.equal((await add('exams', { subjectName: 'Physics' })).status, 400);
  assert.equal((await add('deadlines', { title: '  ', dueDate: '2027-02-10T18:29:00Z' })).status, 400);
  assert.equal((await get('/timetable')).body.data.length, 1);
});

test('temporary Google errors are retried up to three attempts', async () => {
  await connect();
  let failures = 2;
  google.fail = (c) => (c.method === 'POST' && c.url.includes('/events') && failures-- > 0 ? { status: 503, reason: 'backendError' } : undefined);
  await timetable();
  await idle();
  assert.equal(google.events().length, 1);

  google.fail = (c) => (c.method === 'POST' && c.url.includes('/events') ? new Error('socket hang up') : undefined);
  const before = google.count('POST', '/events');
  await confirm('exam_schedule', { exams: [{ subject_name: 'Physics', exam_date: '2027-03-01' }, { subject_name: 'Art', exam_date: '2027-03-02' }] });
  await idle();
  // After three failed attempts the run stops instead of hammering Google with the rest.
  assert.equal(google.count('POST', '/events') - before, 3);
  const status = (await get('/calendar/status')).body.data;
  assert.equal(status.status, 'active');
  assert.equal(status.pending, 2);
  assert.ok(status.lastError);
  assert.ok((await row('calendar_sync_log')).some((l) => l.status === 'failed' && l.error_message));

  google.fail = () => undefined;
  const r = await h.call('POST', '/calendar/resync', uid);
  assert.deepEqual(r.body.data, { eventsCreated: 2, eventsUpdated: 1, eventsDeleted: 0, eventsFailed: 0 });
  assert.equal((await get('/calendar/status')).body.data.lastError, null);
});

test('one rejected event does not block the others', async () => {
  await connect();
  google.fail = (c) => (c.method === 'POST' && c.url.includes('/events') && c.body.includes('Art') ? { status: 400, reason: 'invalid' } : undefined);
  await confirm('exam_schedule', { exams: [{ subject_name: 'Art', exam_date: '2027-03-01' }, { subject_name: 'Physics', exam_date: '2027-03-02' }] });
  await idle();
  assert.equal(google.events().length, 1);
  assert.equal((await get('/calendar/status')).body.data.pending, 1);
});

test('an event created but not recorded is not duplicated', async () => {
  await connect();
  await timetable();
  await idle();
  await h.query('UPDATE timetable_entries SET calendar_event_id = NULL, calendar_hash = NULL WHERE user_id = $1', [me]);
  await calendar.sync(me);
  assert.equal(google.events().length, 1);
});

test('an expired access token is refreshed; a dead refresh token asks to reconnect', async () => {
  await connect();
  google.access.clear();
  await timetable();
  await idle();
  assert.equal(google.events().length, 1);

  google.access.clear();
  google.refresh.clear();
  await confirm('exam_schedule', { exams: [{ subject_name: 'Physics', exam_date: '2027-03-01' }] });
  await idle();
  const status = (await get('/calendar/status')).body.data;
  assert.equal(status.status, 'expired');
  assert.equal(status.pending, 1);
  const r = await h.call('POST', '/calendar/resync', uid);
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'CALENDAR_RECONNECT_REQUIRED');

  await connect();
  await idle();
  assert.equal(google.calendars.size, 1);
  assert.equal(google.events().length, 2);
});

test('disconnect revokes access and keeps events; reconnecting reuses the calendar', async () => {
  await connect();
  await timetable();
  await confirm('exam_schedule', { exams: [{ subject_name: 'Physics', exam_date: '2027-03-01' }] });
  await idle();
  const r = await h.call('DELETE', '/calendar/disconnect', uid);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.revoked, true);
  assert.equal(google.refresh.size, 0);
  assert.equal(google.events().length, 2);
  const [c] = await row('calendar_connections');
  assert.deepEqual([c.status, c.access_token_encrypted, c.refresh_token_encrypted], ['revoked', null, null]);
  assert.equal((await get('/calendar/status')).body.data.status, 'disconnected');
  assert.equal((await h.call('DELETE', '/calendar/disconnect', uid)).status, 404);
  assert.equal((await h.call('POST', '/calendar/resync', uid)).status, 404);

  // Deleted while disconnected: the event goes once the student reconnects.
  const [x] = (await get('/exams')).body.data;
  assert.equal((await h.call('DELETE', `/exams/${x.id}`, uid)).body.data.calendarSyncTriggered, false);
  await connect();
  await idle();
  assert.equal(google.calendars.size, 1);
  assert.deepEqual(google.events().map((e) => e.summary), ['Maths']);
});

test('disconnect still works when Google cannot be reached, and says so', async () => {
  await connect();
  google.fail = () => new Error('offline');
  const r = await h.call('DELETE', '/calendar/disconnect', uid);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.revoked, false);
  assert.equal((await row('calendar_connections'))[0].refresh_token_encrypted, null);
});

test('a calendar deleted in Google is recreated with every event', async () => {
  await connect();
  await timetable();
  await idle();
  google.calendars.clear();
  const r = await h.call('POST', '/calendar/resync', uid);
  assert.equal(r.body.data.eventsCreated, 1);
  assert.equal(google.calendars.size, 1);
  assert.equal(google.events().length, 1);
});

test('resync restores an event the student removed in Google', async () => {
  await connect();
  await timetable();
  await idle();
  google.events()[0].status = 'cancelled';
  await h.call('POST', '/calendar/resync', uid);
  assert.equal(google.events().length, 1);
});

test('an entry deleted while its event is being created leaves nothing behind', async () => {
  await connect();
  let release;
  const held = new Promise((r) => { release = r; });
  let reached;
  const arrived = new Promise((r) => { reached = r; });
  google.before = async (c) => { if (c.method === 'POST' && c.url.includes('/events')) { reached(); await held; } };
  await timetable();
  await arrived;
  const [item] = (await get('/timetable')).body.data;
  await h.call('DELETE', `/timetable/${item.id}`, uid);
  release();
  await idle();
  assert.equal(google.events().length, 0);
});

test('disconnecting during a sync stays disconnected', async () => {
  await connect();
  let release;
  const held = new Promise((r) => { release = r; });
  let reached;
  const arrived = new Promise((r) => { reached = r; });
  google.before = async (c) => { if (c.method === 'POST' && c.url.includes('/events')) { reached(); await held; } };
  await timetable();
  await arrived;
  await h.call('DELETE', '/calendar/disconnect', uid);
  release();
  await idle();
  assert.equal((await row('calendar_connections'))[0].status, 'revoked');
});

test('unfinished syncs resume at startup, and the dashboard shows the connection', async () => {
  await connect();
  await timetable();
  await idle();
  await h.query('UPDATE timetable_entries SET subject_name = $2 WHERE user_id = $1', [me, 'Algebra']);
  await calendar.resumeAll();
  assert.equal(google.events()[0].summary, 'Algebra');
  assert.equal((await get('/analytics/dashboard?timezone=UTC')).body.data.calendar.status, 'active');
});

test('tokens are tamper-evident and logs hide the one-time code', () => {
  const cipher = require('../src/utils/tokenCipher');
  const a = cipher.encrypt('hello');
  assert.notEqual(a, cipher.encrypt('hello'));
  assert.equal(cipher.decrypt(a), 'hello');
  const [iv, tag, text] = a.split(':');
  assert.throws(() => cipher.decrypt([iv, tag, text.replace(/^./, (c) => (c === '0' ? '1' : '0'))].join(':')));

  const logger = require('../src/utils/logger');
  const info = logger.transports[0].format.transform({ [Symbol.for('level')]: 'info', level: 'info', message: 'm', body: { code: 'xyz-code', state: 'xyz-state' } });
  assert.doesNotMatch(JSON.stringify(info), /xyz/);
});
