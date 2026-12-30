const crypto = require('crypto');
const { addDays, daysBetween } = require('./studyPlanner');

/** Turns timetable, exam and deadline rows into Google Calendar events. No I/O here. */

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// Exam schedules give no end time.
const EXAM_MINUTES = 120;
// A deadline is a moment; it is shown as a short block that ends when the work is due.
const DEADLINE_MINUTES = 30;

const remind = (offset = 0) => ({
  useDefault: false,
  overrides: [{ method: 'email', minutes: 24 * 60 - offset }, { method: 'popup', minutes: 60 - offset }],
});

function classEvent(row, timeZone) {
  const weekday = DAYS.indexOf(row.day_of_week.toLowerCase());
  const startDay = new Date(`${row.semester_start_date}T00:00:00Z`).getUTCDay();
  const first = addDays(row.semester_start_date, (weekday - startDay + 7) % 7);
  if (weekday < 0 || first > row.semester_end_date) return null;
  const weeks = Math.floor(daysBetween(first, row.semester_end_date) / 7) + 1;
  return {
    summary: row.subject_name,
    start: { dateTime: `${first}T${row.start_time}:00`, timeZone },
    end: { dateTime: `${first}T${row.end_time}:00`, timeZone },
    recurrence: [`RRULE:FREQ=WEEKLY;COUNT=${weeks}`],
  };
}

function examEvent(row, timeZone) {
  const event = { summary: `Exam: ${row.subject_name}`, reminders: remind() };
  if (!row.start_time) {
    return { ...event, start: { date: row.exam_date }, end: { date: addDays(row.exam_date, 1) } };
  }
  const end = new Date(Date.parse(`${row.exam_date}T${row.start_time}:00Z`) + EXAM_MINUTES * 60000);
  return {
    ...event,
    description: 'The end time is an estimate.',
    start: { dateTime: `${row.exam_date}T${row.start_time}:00`, timeZone },
    end: { dateTime: end.toISOString().slice(0, 19), timeZone },
  };
}

function deadlineEvent(row) {
  const due = new Date(row.due_date);
  return {
    summary: row.title,
    description: [row.subject_name, row.description].filter(Boolean).join('\n\n') || undefined,
    start: { dateTime: new Date(due.getTime() - DEADLINE_MINUTES * 60000).toISOString() },
    end: { dateTime: due.toISOString() },
    reminders: remind(DEADLINE_MINUTES),
  };
}

const BUILDERS = { timetable_entries: classEvent, exam_schedule_entries: examEvent, deadline_records: deadlineEvent };

/** The event for a row, or null when it never takes place. */
function buildEvent(table, row, timeZone) {
  const event = BUILDERS[table](row, timeZone);
  // An explicit status also brings back an event the student had removed.
  return event && { ...event, location: row.location || undefined, status: 'confirmed' };
}

/** The same row always gets the same event id, so a repeated create can't make a second event. */
const eventId = (rowId) => rowId.replaceAll('-', '');

const fingerprint = (calendarId, event) =>
  crypto.createHash('sha256').update(JSON.stringify([calendarId, event])).digest('hex');

/** Rows that describe the same class, exam or deadline, e.g. one document confirmed twice. */
const duplicateKey = (table, row) => {
  const { id, calendar_event_id, calendar_hash, created_at, ...content } = row;
  return JSON.stringify([table, content]).toLowerCase();
};

module.exports = { buildEvent, eventId, fingerprint, duplicateKey };
