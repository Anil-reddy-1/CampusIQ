import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { StudentLayout } from '../../components/layout';
import { Badge, Button, Card, Spinner } from '../../components/ui';
import { plansApi } from '../../services/api';
import { formatDate, localToday } from '../../utils/time';
import type { StudyPlan, StudySession } from '../../types';
import { PlanModal } from './PlanModal';

const PRIORITY = {
  high: { label: 'High priority', variant: 'error' },
  medium: { label: 'Medium priority', variant: 'warning' },
  low: { label: 'Low priority', variant: 'neutral' },
} as const;

const shortDate = (date: string) => formatDate(date, { day: 'numeric', month: 'short' });

export function Planner() {
  // undefined while loading, null when there is no plan
  const [plan, setPlan] = useState<StudyPlan | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [planning, setPlanning] = useState(false);

  const load = () =>
    plansApi.getCurrent().then(
      (current) => {
        setPlan(current);
        setError('');
      },
      (e) => setError(e.message || 'Failed to load your study plan')
    );

  useEffect(() => {
    load();
  }, []);

  const remove = async () => {
    if (!window.confirm('Delete this study plan? Study time you have already logged is kept.')) return;
    try {
      await plansApi.delete();
      setPlan(null);
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Failed to delete the plan');
    }
  };

  const toggle = async (session: StudySession) => {
    try {
      const updated = await plansApi.setCompleted(session.id, !session.completed);
      setPlan((current) => {
        if (!current) return current;
        const sessions = current.sessions.map((s) => (s.id === updated.id ? updated : s));
        return { ...current, sessions, completedSessions: sessions.filter((s) => s.completed).length };
      });
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Failed to update the session');
    }
  };

  return (
    <StudentLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap justify-between items-start gap-4">
          <div>
            <h1 className="font-headline-lg text-on-surface">Study Planner</h1>
            <p className="text-body-md text-on-surface-variant">Built around your classes, exams, deadlines and weak topics</p>
          </div>
          {plan !== undefined && (
            <div className="flex gap-3">
              {plan && (
                <Button variant="outline" onClick={remove}>
                  <Trash2 size={18} />
                  Delete
                </Button>
              )}
              <Button onClick={() => setPlanning(true)}>
                {plan ? <RefreshCw size={18} /> : <Plus size={18} />}
                {plan ? 'Replan' : 'New plan'}
              </Button>
            </div>
          )}
        </div>

        {error ? (
          <Card className="text-center">
            <p className="text-on-surface-variant mb-4">{error}</p>
            <Button variant="outline" onClick={load}>
              Try again
            </Button>
          </Card>
        ) : plan === undefined ? (
          <div className="flex justify-center py-12">
            <Spinner size="lg" />
          </div>
        ) : plan === null ? (
          <Card className="text-center py-12">
            <h2 className="font-headline-md text-on-surface mb-2">No study plan yet</h2>
            <p className="text-on-surface-variant">Create one and we'll find free time for each subject.</p>
          </Card>
        ) : (
          <PlanView key={plan.id} plan={plan} onToggle={toggle} />
        )}
      </div>

      {planning && (
        <PlanModal
          replacing={Boolean(plan)}
          onClose={() => setPlanning(false)}
          onGenerated={(created) => {
            setPlan(created);
            setPlanning(false);
          }}
        />
      )}
    </StudentLayout>
  );
}

function PlanView({ plan, onToggle }: { plan: StudyPlan; onToggle: (session: StudySession) => Promise<void> }) {
  const [showEarlier, setShowEarlier] = useState(false);
  const today = localToday();
  const percent = Math.round((plan.completedSessions / plan.totalSessions) * 100);

  const days = new Map<string, StudySession[]>();
  for (const session of plan.sessions) days.set(session.date, [...(days.get(session.date) ?? []), session]);
  const earlier = [...days].filter(([date]) => date < today);
  const visible = showEarlier ? [...days] : [...days].filter(([date]) => date >= today);

  return (
    <>
      {plan.unscheduled && plan.unscheduled.length > 0 && (
        <Card role="alert" padding="sm" className="bg-tertiary-light">
          <p className="text-sm text-on-surface">
            There wasn't enough free time for {plan.unscheduled.join(', ')}. Replan with more hours per day or a wider study window.
          </p>
        </Card>
      )}

      <Card>
        <div className="flex justify-between text-sm text-on-surface-variant mb-2">
          <span>
            {shortDate(plan.startDate)} – {shortDate(plan.endDate)}
          </span>
          <span>
            {plan.completedSessions} of {plan.totalSessions} sessions done
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Plan progress"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="w-full bg-surface-variant rounded-full h-2"
        >
          <div className="bg-primary h-2 rounded-full smooth-transition" style={{ width: `${percent}%` }} />
        </div>
      </Card>

      {earlier.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => setShowEarlier((v) => !v)}>
          {showEarlier ? 'Hide earlier days' : 'Show earlier days'}
        </Button>
      )}
      {visible.length === 0 && (
        <p className="text-sm text-on-surface-variant">This plan has no sessions left. Replan to keep going.</p>
      )}

      {visible.map(([date, sessions]) => (
        <Card key={date}>
          <h2 className="font-semibold text-on-surface mb-3">
            {date === today && 'Today, '}
            {formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}
          </h2>
          <ul className="space-y-2">
            {sessions.map((session) => (
              <SessionRow key={session.id} session={session} missed={date < today && !session.completed} onToggle={onToggle} />
            ))}
          </ul>
        </Card>
      ))}
    </>
  );
}

interface SessionRowProps {
  session: StudySession;
  missed: boolean;
  onToggle: (session: StudySession) => Promise<void>;
}

function SessionRow({ session, missed, onToggle }: SessionRowProps) {
  const [saving, setSaving] = useState(false);
  const priority = PRIORITY[session.priority];

  return (
    <li>
      <label
        className={`flex items-start gap-4 p-3.5 rounded-xl cursor-pointer ${
          session.completed ? 'bg-secondary-light' : 'bg-surface-container-low hover:bg-surface-container'
        }`}
      >
        <input
          type="checkbox"
          className="w-5 h-5 mt-0.5"
          checked={session.completed}
          disabled={saving}
          onChange={async () => {
            setSaving(true);
            await onToggle(session);
            setSaving(false);
          }}
        />
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-on-surface break-words">{session.subject}</span>
          {session.topic && <span className="block text-sm text-on-surface-variant">{session.topic}</span>}
          <span className="block text-sm text-on-surface-variant mt-1">
            {session.startTime}–{session.endTime}
          </span>
        </span>
        <span className="flex flex-wrap justify-end gap-2">
          {missed && <Badge size="sm">Missed</Badge>}
          {session.isWeak && <Badge size="sm" variant="info">Weak topic</Badge>}
          {!session.completed && (
            <Badge size="sm" variant={priority.variant}>
              {priority.label}
            </Badge>
          )}
        </span>
      </label>
    </li>
  );
}
