const normalize = (text) => String(text ?? '').trim().toLowerCase();
const BATCH_GROUP = 'Lab batch';

/** A legend's names by code. */
function readLegend(legend) {
  return new Map(
    Object.entries(legend ?? {})
      .filter(([, name]) => typeof name === 'string' && name.trim())
      .map(([code, name]) => [normalize(code), name.trim()])
  );
}

/** "CCL (I1)" -> { code: "CCL", batch: "I1" } */
function readCode(text) {
  const match = /^(.+?)\s*\(([^()]+)\)$/.exec(text.trim());
  return match ? { code: match[1], batch: match[2].trim() } : { code: text.trim() };
}

/** The options of a shared cell such as "CSY/DAS" or "CCL (I1) / NSL (I2)": all look like codes, and the legend lists one. */
function readOptions(entry, subjects) {
  if (entry.group || !entry.subject_name.includes('/') || subjects.has(normalize(entry.subject_name))) return null;
  const options = entry.subject_name.split('/').map(readCode);
  const areCodes = options.every(({ code }) => /^[\w&-]{2,8}$/.test(code));
  return areCodes && options.some(({ code }) => subjects.has(normalize(code))) ? options : null;
}

const sameSlot = (a, b) =>
  normalize(a.day_of_week) === normalize(b.day_of_week) &&
  normalize(a.start_time).padStart(5, '0') === normalize(b.start_time).padStart(5, '0');

/** One entry per option of a shared cell, or none when the model already listed them all. */
function splitShared(entry, options, entries) {
  const listed = (code) => entries.some((e) =>
    e.group && sameSlot(e, entry) && normalize(readCode(e.subject_name).code) === normalize(code));
  const teachers = (entry.teacher ?? '').split('/');
  return options.flatMap(({ code, batch }, i) => {
    if (listed(code)) return [];
    const known = entries.find((e) => e.group && normalize(e.choice) === normalize(code));
    return {
      ...entry,
      subject_name: code,
      // Keep every teacher when it isn't clear who teaches which option.
      teacher: teachers.length === options.length ? teachers[i].trim() : entry.teacher,
      group: batch ? BATCH_GROUP : known?.group ?? entry.subject_name,
      choice: batch ?? code,
    };
  });
}

/**
 * Tidy an extracted timetable: split shared cells into their options, and replace short codes with the
 * names in the legend. Done here because the model sometimes leaves cells combined, and guesses names
 * for codes that the legend lacks. Such codes stay as printed.
 */
function expandCodes(raw) {
  const isEntry = (e) => typeof e?.subject_name === 'string' && (e.teacher == null || typeof e.teacher === 'string');
  // Anything malformed is left for validation to report.
  if (!Array.isArray(raw?.entries) || !raw.entries.every(isEntry)) return raw;
  const subjects = readLegend(raw.subjects);
  const teachers = readLegend(raw.teachers);

  const entries = raw.entries.flatMap((entry) => {
    const options = readOptions(entry, subjects);
    return options ? splitShared(entry, options, raw.entries) : entry;
  });

  return {
    ...raw,
    entries: entries.map((entry) => {
      const { code, batch } = readCode(entry.subject_name);
      const printed = batch && normalize(batch) === normalize(entry.choice) ? code : entry.subject_name;
      return {
        ...entry,
        subject_name: subjects.get(normalize(printed)) ?? printed,
        teacher: entry.teacher && entry.teacher.split(',').map((t) => teachers.get(normalize(t)) ?? t.trim()).join(', '),
      };
    }),
  };
}

module.exports = { expandCodes };
