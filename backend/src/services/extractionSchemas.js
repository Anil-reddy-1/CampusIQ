const Joi = require('joi');

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Times are normalised to HH:MM; dates stay strings so no timezone shift can occur.
const time = Joi.string()
  .custom((value, helpers) => {
    const m = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(value);
    if (!m || Number(m[1]) > 23) return helpers.message('{{#label}} must be a time in HH:MM format');
    return `${m[1].padStart(2, '0')}:${m[2]}`;
  });
const date = Joi.string().custom((value, helpers) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  const real = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  return real ? value : helpers.message('{{#label}} must be a valid date (YYYY-MM-DD)');
});
const dateTime = Joi.string().isoDate().raw();

const name = Joi.string().trim().max(255);
const optional = (schema) => schema.empty(Joi.valid('', null));

const timetableEntry = Joi.object({
  day_of_week: Joi.string().valid(...DAYS).insensitive().required(),
  start_time: time.required(),
  end_time: time.required(),
  subject_name: name.required(),
  teacher: optional(name),
  location: optional(name),
});

/** Where students attend different classes, there is an entry per option: `group` is the decision, `choice` the option. */
const extractedTimetableEntry = timetableEntry
  .keys({ group: optional(name), choice: optional(name) })
  .and('group', 'choice');

/** What the model must return before a student sees it. */
const extractionSchemas = {
  timetable: Joi.object({ entries: Joi.array().items(extractedTimetableEntry).min(1).required() }),
  result: Joi.object({
    exam_label: name.required(),
    subjects: Joi.array().min(1).required().items(
      Joi.object({
        subject_name: name.required(),
        marks_obtained: Joi.number().min(0).max(9999).required(),
        max_marks: Joi.number().greater(0).max(9999).required(),
      }).custom((row, helpers) =>
        // Bonus marks may exceed the maximum; ten times it is a misread, and the percentage column can't hold it.
        row.marks_obtained < row.max_marks * 10 ? row : helpers.message('Marks are far above the maximum. Check both numbers')
      )
    ),
  }),
  exam_schedule: Joi.object({
    exams: Joi.array().min(1).required().items(
      Joi.object({
        subject_name: name.required(),
        exam_date: date.required(),
        start_time: optional(time),
        location: optional(name),
      })
    ),
  }),
  deadline: Joi.object({
    deadlines: Joi.array().min(1).required().items(
      Joi.object({
        title: name.required(),
        due_date: dateTime.required(),
        subject_name: optional(name),
        type: optional(Joi.string().valid('assignment', 'project', 'exam', 'other')),
        description: optional(Joi.string().max(5000)),
      })
    ),
  }),
};

/** What a student may confirm: stricter, because it is about to be saved. */
const confirmationSchemas = {
  ...extractionSchemas,
  timetable: Joi.object({
    entries: Joi.array().min(1).required().items(
      timetableEntry.custom((entry, helpers) =>
        entry.end_time > entry.start_time ? entry : helpers.message('End time must be after start time')
      )
    ),
    semester_start_date: date.required(),
    semester_end_date: date.required(),
  }).custom((data, helpers) =>
    data.semester_end_date > data.semester_start_date
      ? data
      : helpers.message('Semester end date must be after its start date')
  ),
};

const DOCUMENT_TYPES = Object.keys(extractionSchemas);
const VALIDATE_OPTIONS = { abortEarly: false, stripUnknown: true };

module.exports = { DAYS, date, time, extractionSchemas, confirmationSchemas, DOCUMENT_TYPES, VALIDATE_OPTIONS };
