/**
 * Pure scheduling logic. Dates are YYYY-MM-DD and times HH:MM in the student's
 * own time zone, so they compare as strings and never shift.
 */
const SESSION_MINUTES = 60;
const BREAK_MINUTES = 15;
const EXAM_MINUTES = 180;
// An exam with no start time could be at any point in the working day.
const UNTIMED_EXAM = { start: '09:00', end: '17:00' };

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEAK_WEIGHT = { high: 3, medium: 2, low: 1 };

const utc = (date) => new Date(`${date}T00:00:00Z`);
const addDays = (date, n) => new Date(utc(date).getTime() + n * 864e5).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 864e5);
const weekdayOf = (date) => WEEKDAYS[utc(date).getUTCDay()];
const shortDate = (date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(utc(date));

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const keyOf = (name) => name.trim().toLowerCase();

/** The date and time right now in a time zone. */
function localNow(timezone, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(now).map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

const classesOn = (date, classes) =>
  classes.filter((c) => c.day === weekdayOf(date) && c.from <= date && date <= c.to);

/** Start times (in minutes) at which a session fits on one day. */
function openSlots(date, { today, now, dayStart, dayEnd, classes, exams, logged }) {
  const busy = [
    ...classesOn(date, classes),
    ...logged.filter((s) => s.date === date),
    ...exams.filter((e) => e.date === date).map((e) =>
      e.time ? { start: e.time, end: toTime(Math.min(toMinutes(e.time) + EXAM_MINUTES, 1439)) } : UNTIMED_EXAM),
  ]
    .map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.end) }))
    .sort((a, b) => a.start - b.start);

  let from = toMinutes(dayStart);
  if (date === today) from = Math.max(from, Math.ceil(toMinutes(now) / 15) * 15);

  const slots = [];
  for (const { start, end } of [...busy, { start: toMinutes(dayEnd), end: Infinity }]) {
    const until = Math.min(start, toMinutes(dayEnd));
    for (; from + SESSION_MINUTES <= until; from += SESSION_MINUTES + BREAK_MINUTES) slots.push(from);
    from = Math.max(from, end);
  }
  return slots;
}

/** One entry per subject, holding everything that makes it worth studying. */
function collectSubjects({ exams, deadlines, weakTopics, poorSubjects, classes }) {
  const subjects = new Map();
  const get = (name) => {
    const key = keyOf(name);
    if (!subjects.has(key)) subjects.set(key, { name: name.trim(), exams: [], deadlines: [], weak: null, poor: false, base: 0 });
    return subjects.get(key);
  };

  for (const e of exams) get(e.subject).exams.push(e.date);
  for (const d of deadlines) get(d.subject || d.title).deadlines.push(d);
  for (const w of weakTopics) get(w.subject).weak = w.severity;
  if (subjects.size === 0) for (const c of classes) get(c.subject).base = 1;
  for (const name of poorSubjects) {
    const subject = subjects.get(keyOf(name));
    if (subject) subject.poor = true;
  }
  for (const s of subjects.values()) {
    s.exams.sort();
    s.deadlines.sort((a, b) => a.due.localeCompare(b.due));
  }
  return [...subjects.values()];
}

/** How much a subject matters for a session at this time, and why. Zero means nothing left to study for. */
function assess(subject, date, end) {
  const exam = subject.exams.find((d) => d > date);
  const deadline = subject.deadlines.find((d) => d.due >= `${date} ${end}`);

  let examWeight = 0;
  if (exam) {
    const days = daysBetween(date, exam);
    examWeight = days <= 3 ? 8 : days <= 7 ? 6 : days <= 14 ? 4 : days <= 30 ? 2 : 1;
  }
  let deadlineWeight = 0;
  if (deadline) {
    const days = daysBetween(date, deadline.due.slice(0, 10));
    deadlineWeight = days <= 2 ? 6 : days <= 7 ? 4 : days <= 14 ? 2 : 1;
  }

  const examsOver = subject.exams.length > 0 && !exam;
  const standing = examsOver ? 0 : (WEAK_WEIGHT[subject.weak] || 0) + subject.base;
  let weight = examWeight + deadlineWeight + standing;
  if (weight > 0 && subject.poor && !examsOver) weight += 1;

  let topic = null;
  if (deadlineWeight > examWeight) {
    topic = `${subject.name === deadline.title.trim() ? 'Finish' : deadline.title} (due ${shortDate(deadline.due.slice(0, 10))})`;
  } else if (exam) topic = `Revise for the exam on ${shortDate(exam)}`;
  else if (subject.weak) topic = 'Practise this weak subject';
  return { weight, topic: topic && topic.slice(0, 255) };
}

/**
 * Lay out one-hour sessions in the student's free time.
 * Subjects take turns in proportion to their weight, so urgent and weak ones
 * come up more often without crowding out the rest.
 */
function buildPlan(input) {
  const subjects = collectSubjects(input);
  const credit = new Map(subjects.map((s) => [s, 0]));
  const sessions = [];

  for (let date = input.today; date <= input.endDate; date = addDays(date, 1)) {
    const done = input.logged.filter((s) => s.date === date).length;
    let left = input.hoursPerDay - done;
    for (const start of openSlots(date, input)) {
      if (left <= 0) break;
      const end = toTime(start + SESSION_MINUTES);
      const active = subjects.map((subject) => ({ subject, ...assess(subject, date, end) })).filter((a) => a.weight > 0);
      if (active.length === 0) continue;

      const total = active.reduce((sum, a) => sum + a.weight, 0);
      for (const a of active) credit.set(a.subject, credit.get(a.subject) + a.weight / total);
      const pick = active.reduce((best, a) => (credit.get(a.subject) > credit.get(best.subject) + 1e-9 ? a : best));
      credit.set(pick.subject, credit.get(pick.subject) - 1);

      sessions.push({
        date, start: toTime(start), end, duration: SESSION_MINUTES,
        subject: pick.subject.name, topic: pick.topic,
        priority: pick.weight >= 6 ? 'high' : pick.weight >= 3 ? 'medium' : 'low',
        isWeak: Boolean(pick.subject.weak),
      });
      left -= 1;
    }
  }

  const planned = new Set(sessions.map((s) => s.subject));
  const dueInRange = (s) =>
    s.exams.some((d) => d > input.today && d <= input.endDate) || s.deadlines.some((d) => d.due.slice(0, 10) <= input.endDate);
  return { sessions, unscheduled: subjects.filter((s) => dueInRange(s) && !planned.has(s.name)).map((s) => s.name) };
}

/** @param {string[]} days - Distinct active dates, oldest first */
function streaks(days, today) {
  let run = 0;
  let longest = 0;
  days.forEach((day, i) => {
    run = i > 0 && daysBetween(days[i - 1], day) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  // Today isn't over, so a streak that reached yesterday still stands.
  const alive = days.length > 0 && daysBetween(days[days.length - 1], today) <= 1;
  return { current: alive ? run : 0, longest };
}

module.exports = { addDays, buildPlan, classesOn, daysBetween, localNow, streaks };
