import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { StudentLayout } from '../../components/layout';
import { Badge, Button, Card, Spinner } from '../../components/ui';
import { scheduleApi } from '../../services/api';
import type { Term } from '../../services/api/schedule.api';
import { formatDate, localToday } from '../../utils/time';
import type { DeadlineRecord, ExamRecord, ScheduleKind, TimetableRecord } from '../../types';
import { FORM_CONFIG, type ExtractableType, type Field } from './extractionFields';
import { ScheduleEntryModal } from './ScheduleEntryModal';
import { WeeklyGrid } from './WeeklyGrid';

/** The review form's fields, under the names the schedule API uses. */
const editFields = (type: ExtractableType): Field[] =>
  FORM_CONFIG[type].fields.map((f) => ({ ...f, key: f.key.replace(/_(.)/g, (_, c: string) => c.toUpperCase()) }));

const TABS: Record<ScheduleKind, { label: string; noun: string; empty: string; fields: Field[] }> = {
  timetable: { label: 'Timetable', noun: 'class', empty: 'No classes saved yet.', fields: editFields('timetable') },
  exams: { label: 'Exams', noun: 'exam', empty: 'No exams saved yet.', fields: editFields('exam_schedule') },
  deadlines: { label: 'Deadlines', noun: 'deadline', empty: 'No deadlines saved yet.', fields: editFields('deadline') },
};
const KINDS = Object.keys(TABS) as ScheduleKind[];

const TERM_FIELDS: Field[] = [
  { key: 'start', label: 'Semester starts', type: 'date', required: true },
  { key: 'end', label: 'Semester ends', type: 'date', required: true },
];

/** A class belongs to a semester; when editing, its dates are changed for the whole timetable instead. */
const CLASS_TERM_FIELDS: Field[] = [
  { key: 'semesterStartDate', label: 'Semester starts', type: 'date', required: true },
  { key: 'semesterEndDate', label: 'Semester ends', type: 'date', required: true },
];

function checkEntry(v: Record<string, string>): string | undefined {
  if (v.endTime && v.endTime <= v.startTime) return 'The end time must be after the start time.';
  if (v.semesterEndDate && v.semesterEndDate <= v.semesterStartDate) return 'The semester must end after it starts.';
}

type AnyRecord = TimetableRecord | ExamRecord | DeadlineRecord;
type Items =
  | { kind: 'timetable'; records: TimetableRecord[] }
  | { kind: 'exams'; records: ExamRecord[] }
  | { kind: 'deadlines'; records: DeadlineRecord[] };

const fullDate = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const termLabel = ({ start, end }: Term) => {
  const format = (date: string) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${format(start)} – ${format(end)}`;
};
const nameOf = (record: AnyRecord) => ('title' in record ? record.title : record.subjectName);

export function Schedule() {
  const [params, setParams] = useSearchParams();
  const kind = KINDS.find((k) => k === params.get('tab')) ?? 'timetable';

  return (
    <StudentLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-headline-lg text-on-surface">My Schedule</h1>
          <p className="text-body-md text-on-surface-variant">
            Add, correct or remove classes, exams and deadlines. If you have a study plan,{' '}
            <Link to="/planner" className="text-primary underline">
              replan
            </Link>{' '}
            afterwards to fit it around the changes.
          </p>
        </div>

        <nav aria-label="Schedule sections" className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-current={k === kind ? 'page' : undefined}
              onClick={() => setParams({ tab: k }, { replace: true })}
              className={`px-4 py-2 rounded-xl text-sm font-medium smooth-transition focus-ring ${
                k === kind ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {TABS[k].label}
            </button>
          ))}
        </nav>

        <ScheduleList key={kind} kind={kind} />
      </div>
    </StudentLayout>
  );
}

function ScheduleList({ kind }: { kind: ScheduleKind }) {
  const { noun, empty, fields } = TABS[kind];
  // undefined while loading
  const [items, setItems] = useState<Items | undefined>(undefined);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [editingTerm, setEditingTerm] = useState<Term | null>(null);
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(
    () =>
      scheduleApi.list(kind).then(
        (records) => {
          setItems({ kind, records } as Items);
          setError('');
        },
        (e) => setError(e.message || 'Failed to load your schedule')
      ),
    [kind]
  );

  useEffect(() => {
    load();
  }, [load]);

  const done = async (message: string, { calendarSyncTriggered }: { calendarSyncTriggered: boolean }) => {
    toast.success(calendarSyncTriggered ? `${message} Updating Google Calendar.` : message);
    await load();
  };

  const remove = async (question: string, action: () => Promise<{ calendarSyncTriggered: boolean }>) => {
    if (!window.confirm(question)) return;
    try {
      await done('Deleted.', await action());
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Failed to delete');
      await load();
    }
  };

  const removeRecord = (record: AnyRecord) =>
    remove(`Delete the ${noun} "${nameOf(record)}"?`, () => {
      setEditing(null);
      return scheduleApi.delete(kind, record.id);
    });

  const actions = (record: AnyRecord) => (
    <RowActions
      name={nameOf(record)}
      onEdit={() => setEditing(record)}
      onDelete={() => removeRecord(record)}
    />
  );

  if (error) {
    return (
      <Card className="text-center">
        <p role="alert" className="text-on-surface-variant mb-4">
          {error}
        </p>
        <Button variant="outline" onClick={load}>
          Try again
        </Button>
      </Card>
    );
  }
  if (!items) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }

  const terms = items.kind === 'timetable' ? groupByTerm(items.records) : [];

  const today = localToday();
  const isPast = (record: ExamRecord | DeadlineRecord) =>
    'examDate' in record ? record.examDate < today : new Date(record.dueDate) < new Date();
  const dated: (ExamRecord | DeadlineRecord)[] = items.kind === 'timetable' ? [] : items.records;
  const past = dated.filter(isPast);
  const upcoming = dated.filter((r) => !isPast(r));

  const datedRow = (record: ExamRecord | DeadlineRecord) =>
    'examDate' in record ? (
      <Row
        key={record.id}
        title={record.subjectName}
        details={[fullDate(record.examDate), record.startTime ?? 'No start time', record.location]}
        actions={actions(record)}
      />
    ) : (
      <Row
        key={record.id}
        title={record.title}
        badge={record.type && <Badge size="sm" className="capitalize">{record.type}</Badge>}
        details={[
          `Due ${new Date(record.dueDate).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`,
          record.subjectName,
        ]}
        note={record.description}
        actions={actions(record)}
      />
    );

  return (
    <>
      <Button onClick={() => setAdding(true)}>
        <Plus size={18} />
        Add {noun}
      </Button>

      {items.records.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-on-surface-variant">
            {empty} Add one here or{' '}
            <Link to="/extraction" className="text-primary font-medium underline">
              upload a document
            </Link>
            .
          </p>
        </Card>
      ) : items.kind === 'timetable' ? (
        terms.map(({ term, classes }) => (
          <Card key={`${term.start}/${term.end}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="font-semibold text-on-surface flex flex-wrap items-center gap-2">
                {termLabel(term)}
                {term.end < today && <Badge size="sm">Ended</Badge>}
              </h2>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditingTerm(term)}>
                  Change dates
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    remove(
                      `Delete this timetable (${classes.length} ${classes.length === 1 ? 'class' : 'classes'})?`,
                      () => scheduleApi.deleteTerm(term)
                    )
                  }
                >
                  Delete timetable
                </Button>
              </div>
            </div>
            <WeeklyGrid classes={classes} onSelect={setEditing} />
          </Card>
        ))
      ) : (
        <Card>
          {upcoming.length > 0 ? (
            <ul className="space-y-2">{upcoming.map(datedRow)}</ul>
          ) : (
            <p className="text-sm text-on-surface-variant">Nothing coming up.</p>
          )}
          {past.length > 0 && (
            <div className="mt-4">
              <Button variant="ghost" size="sm" aria-expanded={showPast} onClick={() => setShowPast((v) => !v)}>
                {showPast ? 'Hide past' : `Show past (${past.length})`}
              </Button>
              {showPast && <ul className="space-y-2 mt-2">{[...past].reverse().map(datedRow)}</ul>}
            </div>
          )}
        </Card>
      )}

      {adding && (
        <ScheduleEntryModal
          adding
          title={`Add ${noun}`}
          fields={kind === 'timetable' ? [...fields, ...CLASS_TERM_FIELDS] : fields}
          record={terms.length > 0 ? { semesterStartDate: terms[0].term.start, semesterEndDate: terms[0].term.end } : {}}
          check={checkEntry}
          onSave={async (values) => {
            const result = await scheduleApi.create(kind, values);
            setAdding(false);
            await done('Added.', result);
          }}
          onClose={() => setAdding(false)}
        />
      )}
      {editing && (
        <ScheduleEntryModal
          title={`Edit ${noun}`}
          fields={fields}
          record={{ ...editing }}
          check={checkEntry}
          onSave={async (changes) => {
            const result = await scheduleApi.update(kind, editing.id, changes);
            setEditing(null);
            await done('Saved.', result);
          }}
          // Exams and deadlines have a delete button in their row.
          onDelete={kind === 'timetable' ? () => removeRecord(editing) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
      {editingTerm && (
        <ScheduleEntryModal
          title="Change semester dates"
          note="This applies to every class in this timetable."
          fields={TERM_FIELDS}
          record={{ ...editingTerm }}
          check={(v) => (v.end <= v.start ? 'The semester must end after it starts.' : undefined)}
          onSave={async (changes) => {
            const result = await scheduleApi.updateTerm(editingTerm, { ...editingTerm, ...changes });
            setEditingTerm(null);
            await done('Saved.', result);
          }}
          onClose={() => setEditingTerm(null)}
        />
      )}
    </>
  );
}

/** Classes by term, latest term first; the API already sorts them by day and time. */
function groupByTerm(records: TimetableRecord[]) {
  const groups = new Map<string, { term: Term; classes: TimetableRecord[] }>();
  for (const record of records) {
    const term = { start: record.semesterStartDate, end: record.semesterEndDate };
    const key = `${term.start}/${term.end}`;
    const group = groups.get(key) ?? { term, classes: [] };
    group.classes.push(record);
    groups.set(key, group);
  }
  return [...groups].sort(([a], [b]) => b.localeCompare(a)).map(([, group]) => group);
}

interface RowProps {
  title: string;
  badge?: ReactNode;
  details: (string | null)[];
  note?: string | null;
  actions: ReactNode;
}

function Row({ title, badge, details, note, actions }: RowProps) {
  return (
    <li className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-container-low">
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-on-surface break-words">
          {title} {badge}
        </p>
        <p className="text-sm text-on-surface-variant break-words">{details.filter(Boolean).join(' · ')}</p>
        {note && (
          <p className="text-sm text-on-surface-variant mt-1 break-words" style={{ whiteSpace: 'pre-line' }}>
            {note}
          </p>
        )}
      </div>
      {actions}
    </li>
  );
}

function RowActions({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  const className = 'p-2 rounded-lg text-on-surface-variant focus-ring';
  return (
    <div className="flex flex-shrink-0">
      <button type="button" aria-label={`Edit ${name}`} onClick={onEdit} className={`${className} hover:text-primary`}>
        <Pencil size={18} />
      </button>
      <button type="button" aria-label={`Delete ${name}`} onClick={onDelete} className={`${className} hover:text-error`}>
        <Trash2 size={18} />
      </button>
    </div>
  );
}
