const { test } = require('node:test');
const assert = require('node:assert/strict');
const { expandCodes } = require('../src/services/timetableCodes');

const subjects = { CSY: 'Cyber Security', DAS: 'Data Analysis', CCL: 'Cloud Lab', NSL: 'Security Lab' };
const teachers = { KPA: 'Ms. Iyer', GAA: 'Ms. Bose' };
const at = (day_of_week, start_time, end_time, subject_name, more = {}) => ({ day_of_week, start_time, end_time, subject_name, ...more });
const read = (...entries) => expandCodes({ subjects, teachers, entries }).entries
  .map((e) => [e.day_of_week.slice(0, 3), e.subject_name, e.teacher, e.group, e.choice]);
const csy = (day) => at(day, '09:10', '10:10', 'CSY', { teacher: 'KPA', group: 'PE-II', choice: 'CSY' });
const das = (day) => at(day, '09:10', '10:10', 'DAS', { teacher: 'GAA', group: 'PE-II', choice: 'DAS' });

test('a shared cell repeated next to its own options is dropped', () => {
  assert.deepEqual(read(at('Monday', '9:10', '10:10', 'CSY/DAS', { teacher: 'KPA/GAA' }), csy('Monday'), das('Monday')), [
    ['Mon', 'Cyber Security', 'Ms. Iyer', 'PE-II', 'CSY'], ['Mon', 'Data Analysis', 'Ms. Bose', 'PE-II', 'DAS'],
  ]);
});

test('a shared cell without options is split, joining the group its codes have elsewhere', () => {
  const rows = read(csy('Monday'), das('Monday'), at('Friday', '13:40', '14:40', 'CSY / DAS', { teacher: 'KPA/ GAA' }));
  assert.deepEqual(rows.slice(2), [
    ['Fri', 'Cyber Security', 'Ms. Iyer', 'PE-II', 'CSY'], ['Fri', 'Data Analysis', 'Ms. Bose', 'PE-II', 'DAS'],
  ]);
  assert.deepEqual(read(at('Friday', '13:40', '14:40', 'CSY/DAS', { teacher: 'KPA' })), [
    ['Fri', 'Cyber Security', 'Ms. Iyer', 'CSY/DAS', 'CSY'], ['Fri', 'Data Analysis', 'Ms. Iyer', 'CSY/DAS', 'DAS'],
  ]);
});

test('batch cells are split by batch, and a batch printed after a code is removed', () => {
  assert.deepEqual(read(at('Thursday', '11:10', '12:50', 'CCL (I1) / NSL (I2)')).map((r) => [r[1], r[3], r[4]]),
    [['Cloud Lab', 'Lab batch', 'I1'], ['Security Lab', 'Lab batch', 'I2']]);
  assert.equal(read(at('Friday', '11:10', '12:50', 'CCL (I2)', { group: 'Lab batch', choice: 'I2' }))[0][1], 'Cloud Lab');
});

test('an ordinary name containing a slash is kept as it is', () => {
  assert.deepEqual(read(at('Monday', '09:10', '10:10', 'CI/CD'), csy('Monday')).map((r) => r[1]), ['CI/CD', 'Cyber Security']);
});

test('a shared cell is split even when the legend lacks one of its codes', () => {
  assert.deepEqual(read(at('Friday', '13:40', '14:40', 'CSY/DAS/APM')).map((r) => [r[1], r[3], r[4]]), [
    ['Cyber Security', 'CSY/DAS/APM', 'CSY'], ['Data Analysis', 'CSY/DAS/APM', 'DAS'], ['APM', 'CSY/DAS/APM', 'APM'],
  ]);
});
