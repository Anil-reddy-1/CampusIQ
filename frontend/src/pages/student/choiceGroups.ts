import type { Row } from './extractionFields';

/** A decision a student makes once, such as which elective they take or which lab batch they are in. */
export interface ChoiceGroup {
  key: string;
  label: string;
  options: { key: string; label: string }[];
}

/** Group key -> chosen option key, or NONE. */
export type Answers = Record<string, string>;

export const NONE = '';

const normalize = (text: string | undefined) => (text ?? '').trim().toLowerCase();

/** The decisions in an extracted timetable. A group with a single option leaves nothing to decide. */
export function choiceGroups(rows: Row[]): ChoiceGroup[] {
  const groups = new Map<string, { label: string; options: Map<string, { code: string; subjects: Map<string, string> }> }>();
  for (const row of rows) {
    const key = normalize(row.group);
    const choice = normalize(row.choice);
    if (!key || !choice) continue;
    const group = groups.get(key) ?? { label: row.group.trim(), options: new Map() };
    const option = group.options.get(choice) ?? { code: row.choice.trim(), subjects: new Map() };
    option.subjects.set(normalize(row.subject_name), row.subject_name.trim());
    group.options.set(choice, option);
    groups.set(key, group);
  }

  return [...groups]
    .filter(([, { options }]) => options.size > 1)
    .map(([key, { label, options }]) => {
      const list = [...options].map(([choice, { code, subjects }]) => ({ key: choice, code, subjects: [...subjects] }));
      // Subject names identify electives; a lab batch covers several subjects, so only its code does.
      const distinct = new Set(list.map(({ subjects }) => subjects[0][0]));
      const bySubject = distinct.size === list.length && list.every(({ subjects }) => subjects.length === 1);
      return {
        key,
        label,
        options: list.map(({ key: choice, code, subjects: [[subjectKey, subject]] }) => ({
          key: choice,
          label: !bySubject ? code : subjectKey === choice ? subject : `${subject} (${code})`,
        })),
      };
    });
}

/** Whether the student attends this class. False while its question is unanswered. */
export function isAttended(row: Row, groups: ChoiceGroup[], answers: Answers): boolean {
  const key = normalize(row.group);
  if (!groups.some((group) => group.key === key)) return true;
  return answers[key] === normalize(row.choice);
}
