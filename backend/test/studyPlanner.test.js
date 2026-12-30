const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildPlan, streaks } = require('../src/services/studyPlanner');

// 2026-01-05 is a Monday.
const plan = (over = {}) => buildPlan({
  today: '2026-01-05', now: '06:00', endDate: '2026-01-11', hoursPerDay: 3, dayStart: '08:00', dayEnd: '20:00',
  classes: [], exams: [], deadlines: [], weakTopics: [], poorSubjects: [], logged: [], ...over,
});
const cls = (day, start, end, over = {}) => ({ day, start, end, subject: 'OS', from: '2026-01-01', to: '2026-05-01', ...over });
const exam = (subject, date, time = null) => ({ subject, date, time });
const count = (p, subject) => p.sessions.filter((s) => s.subject === subject).length;
const overlaps = (s, start, end) => s.start < end && start < s.end;

test('never clashes with classes and respects the daily limit and hours', () => {
  const classes = [cls('Monday', '09:00', '12:00'), cls('Monday', '11:00', '13:30'), cls('Tuesday', '08:30', '19:30')];
  const { sessions } = plan({ classes, exams: [exam('OS', '2026-01-20')] });
  for (const s of sessions) {
    assert.ok(s.start >= '08:00' && s.end <= '20:00');
    if (s.date === '2026-01-05') assert.ok(!overlaps(s, '09:00', '13:30'), JSON.stringify(s));
    assert.notEqual(s.date, '2026-01-06');
  }
  const perDay = Map.groupBy(sessions, (s) => s.date);
  for (const day of perDay.values()) {
    assert.ok(day.length <= 3);
    day.forEach((s, i) => i && assert.ok(day[i - 1].end <= s.start));
  }
  assert.equal(perDay.size, 6);
});

test('ignores classes outside their semester', () => {
  const p = plan({ classes: [cls('Tuesday', '08:00', '20:00', { to: '2026-01-05' })], exams: [exam('OS', '2026-01-20')] });
  assert.ok(p.sessions.some((s) => s.date === '2026-01-06'));
});

test('a one hour gap between classes is usable', () => {
  const p = plan({ endDate: '2026-01-05', classes: [cls('Monday', '08:00', '10:00'), cls('Monday', '11:00', '20:00')], exams: [exam('OS', '2026-01-20')] });
  assert.deepEqual(p.sessions.map((s) => [s.start, s.end]), [['10:00', '11:00']]);
});

test('starts after the current time today', () => {
  const p = plan({ now: '17:50', endDate: '2026-01-05', exams: [exam('OS', '2026-01-20')] });
  assert.deepEqual(p.sessions.map((s) => s.start), ['18:00']);
});

test('gives nearer exams and weak subjects more time', () => {
  const near = plan({ exams: [exam('Near', '2026-01-12'), exam('Far', '2026-02-25')] });
  assert.ok(count(near, 'Near') > count(near, 'Far') && count(near, 'Far') > 0);
  const weak = plan({ exams: [exam('Weak', '2026-01-25'), exam('Fine', '2026-01-25')], weakTopics: [{ subject: 'weak', severity: 'high' }] });
  assert.ok(count(weak, 'Weak') > count(weak, 'Fine'));
  assert.ok(weak.sessions.find((s) => s.subject === 'Weak').isWeak);
});

test('stops a subject once its exam arrives and keeps the exam time free', () => {
  const p = plan({ exams: [exam('OS', '2026-01-07', '10:00'), exam('DB', '2026-01-10')] });
  assert.ok(p.sessions.filter((s) => s.subject === 'OS').every((s) => s.date < '2026-01-07'));
  assert.ok(p.sessions.filter((s) => s.date === '2026-01-07').every((s) => !overlaps(s, '10:00', '13:00')));
  assert.ok(p.sessions.every((s) => s.date < '2026-01-10'));
});

test('deadline work ends before it is due', () => {
  const p = plan({ deadlines: [{ title: 'Lab report', subject: null, due: '2026-01-06 09:30' }, { title: 'Essay', subject: 'English', due: '2026-01-09 23:59' }] });
  const lab = p.sessions.filter((s) => s.subject === 'Lab report');
  assert.ok(lab.length > 0 && lab.every((s) => `${s.date} ${s.end}` <= '2026-01-06 09:30'));
  assert.match(p.sessions.find((s) => s.subject === 'English').topic, /Essay/);
});

test('reports exams that could not be fitted in', () => {
  const p = plan({ now: '18:30', hoursPerDay: 1, exams: ['A', 'B', 'C'].map((s) => exam(s, '2026-01-06')) });
  assert.equal(p.sessions.length, 1);
  assert.equal(p.unscheduled.length, 2);
});

test('falls back to timetable subjects, and to nothing', () => {
  assert.ok(count(plan({ classes: [cls('Monday', '09:00', '10:00')] }), 'OS') > 0);
  assert.equal(plan().sessions.length, 0);
});

test('sessions already completed today use up the daily limit and their time', () => {
  const p = plan({ endDate: '2026-01-05', logged: [{ date: '2026-01-05', start: '08:00', end: '09:00' }], exams: [exam('OS', '2026-01-20')] });
  assert.deepEqual(p.sessions.map((s) => s.start), ['09:00', '10:15']);
});

test('streaks survive until a whole day is missed', () => {
  assert.deepEqual(streaks(['2026-01-01', '2026-01-02', '2026-01-04', '2026-01-05'], '2026-01-06'), { current: 2, longest: 2 });
  assert.deepEqual(streaks(['2026-02-28', '2026-03-01', '2026-03-02'], '2026-03-02'), { current: 3, longest: 3 });
  assert.deepEqual(streaks(['2026-01-01', '2026-01-02'], '2026-01-06'), { current: 0, longest: 2 });
  assert.deepEqual(streaks([], '2026-01-06'), { current: 0, longest: 0 });
});

test('a class that is already over does not reopen the past', () => {
  const p = plan({ now: '17:50', endDate: '2026-01-05', classes: [cls('Monday', '09:00', '11:00')], exams: [exam('OS', '2026-01-20')] });
  assert.deepEqual(p.sessions.map((s) => s.start), ['18:00']);
});
