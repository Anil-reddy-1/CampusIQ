import type { DocumentType } from '../../types';

export type ExtractableType = Exclude<DocumentType, 'notes'>;
export type Row = Record<string, string>;

export interface FormValues {
  meta: Row;
  rows: Row[];
}

export interface Field {
  key: string;
  label: string;
  type: 'text' | 'time' | 'date' | 'datetime-local' | 'number' | 'select' | 'textarea';
  required?: boolean;
  options?: string[];
}

export interface FormConfig {
  /** Name of the list in the API payload. */
  listKey: string;
  rowLabel: string;
  meta: Field[];
  fields: Field[];
  /** Extracted with each row to help the student review, but neither edited nor saved. */
  reviewKeys?: string[];
}

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const FORM_CONFIG: Record<ExtractableType, FormConfig> = {
  timetable: {
    listKey: 'entries',
    rowLabel: 'Class',
    meta: [
      { key: 'semester_start_date', label: 'Semester starts', type: 'date', required: true },
      { key: 'semester_end_date', label: 'Semester ends', type: 'date', required: true },
    ],
    fields: [
      { key: 'subject_name', label: 'Subject', type: 'text', required: true },
      { key: 'day_of_week', label: 'Day', type: 'select', options: DAYS, required: true },
      { key: 'start_time', label: 'Starts', type: 'time', required: true },
      { key: 'end_time', label: 'Ends', type: 'time', required: true },
      { key: 'teacher', label: 'Teacher', type: 'text' },
      { key: 'location', label: 'Location', type: 'text' },
    ],
    reviewKeys: ['group', 'choice'],
  },
  result: {
    listKey: 'subjects',
    rowLabel: 'Subject',
    meta: [{ key: 'exam_label', label: 'Exam name', type: 'text', required: true }],
    fields: [
      { key: 'subject_name', label: 'Subject', type: 'text', required: true },
      { key: 'marks_obtained', label: 'Marks', type: 'number', required: true },
      { key: 'max_marks', label: 'Out of', type: 'number', required: true },
    ],
  },
  exam_schedule: {
    listKey: 'exams',
    rowLabel: 'Exam',
    meta: [],
    fields: [
      { key: 'subject_name', label: 'Subject', type: 'text', required: true },
      { key: 'exam_date', label: 'Date', type: 'date', required: true },
      { key: 'start_time', label: 'Starts', type: 'time' },
      { key: 'location', label: 'Location', type: 'text' },
    ],
  },
  deadline: {
    listKey: 'deadlines',
    rowLabel: 'Deadline',
    meta: [],
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'due_date', label: 'Due', type: 'datetime-local', required: true },
      { key: 'subject_name', label: 'Subject', type: 'text' },
      { key: 'type', label: 'Type', type: 'select', options: ['assignment', 'project', 'exam', 'other'] },
      { key: 'description', label: 'Notes', type: 'textarea' },
    ],
  },
};

/** ISO text to the local "YYYY-MM-DDTHH:MM" that a datetime-local input needs. */
function toLocalInput(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T23:59`;
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return value.slice(0, 16);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const emptyRow = (fields: Field[]): Row => Object.fromEntries(fields.map((f) => [f.key, '']));

export const newRow = (type: ExtractableType): Row => emptyRow(FORM_CONFIG[type].fields);

/** An API value to the text its input shows. */
export function toInputText(field: Field, value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return field.type === 'datetime-local' && text ? toLocalInput(text) : text;
}

/** An input's text to its API value. */
export function toApiValue(field: Field, input: string): string | number | null {
  const text = input.trim();
  if (!text) return null;
  if (field.type === 'number') return Number(text);
  if (field.type === 'datetime-local') return new Date(text).toISOString();
  return text;
}

/** Extracted JSON (or nothing, for manual entry) to editable form values. */
export function toFormValues(type: ExtractableType, data: Record<string, unknown> | null | undefined): FormValues {
  const { listKey, meta, fields, reviewKeys = [] } = FORM_CONFIG[type];
  const read = (source: Record<string, unknown>, list: Field[]): Row =>
    Object.fromEntries(list.map((f) => [f.key, toInputText(f, source[f.key])]));
  const list = (data?.[listKey] as Record<string, unknown>[] | undefined) ?? [];
  const readRow = (source: Record<string, unknown>): Row => ({
    ...read(source, fields),
    ...Object.fromEntries(reviewKeys.map((key) => [key, String(source[key] ?? '')])),
  });
  return { meta: read(data ?? {}, meta), rows: list.length ? list.map(readRow) : [emptyRow(fields)] };
}

/** Form values to the confirm payload. */
export function toPayload(type: ExtractableType, values: FormValues): Record<string, unknown> {
  const { listKey, meta, fields } = FORM_CONFIG[type];
  const write = (row: Row, list: Field[]) =>
    Object.fromEntries(list.map((f) => [f.key, toApiValue(f, row[f.key])]));
  return { ...write(values.meta, meta), [listKey]: values.rows.map((r) => write(r, fields)) };
}
