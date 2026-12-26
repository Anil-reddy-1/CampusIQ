import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Input, Modal } from '../../components/ui';
import { plansApi } from '../../services/api';
import { localToday } from '../../utils/time';
import type { StudyPlan } from '../../types';
import { LabelledSelect } from './GenerateModal';

interface PlanModalProps {
  /** Whether a plan already exists and will be replaced. */
  replacing: boolean;
  onClose: () => void;
  onGenerated: (plan: StudyPlan) => void;
}

export function PlanModal({ replacing, onClose, onGenerated }: PlanModalProps) {
  const [endDate, setEndDate] = useState('');
  const [hoursPerDay, setHoursPerDay] = useState('3');
  const [dayStart, setDayStart] = useState('08:00');
  const [dayEnd, setDayEnd] = useState('21:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code?: string; message?: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dayEnd <= dayStart) return setError({ message: 'The end of your study window must be after its start.' });
    setBusy(true);
    setError(null);
    try {
      onGenerated(
        await plansApi.generate({ endDate: endDate || undefined, hoursPerDay: Number(hoursPerDay), dayStart, dayEnd })
      );
    } catch (err) {
      setError(err as { code?: string; message?: string });
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={replacing ? 'Replace study plan' : 'New study plan'}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-on-surface-variant">
          Sessions fit around your classes. Closer exams and weak subjects get more time.
          {replacing && ' Study time you have already logged is kept.'}
        </p>
        <Input
          label="Plan until (optional)"
          aria-label="Plan until"
          type="date"
          min={localToday()}
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          helperText="Leave blank to plan up to your last exam or deadline."
        />
        <LabelledSelect label="Most hours per day" value={hoursPerDay} onChange={setHoursPerDay}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </LabelledSelect>
        <div className="grid grid-cols-2 gap-4">
          <Input label="Not before" aria-label="Not before" type="time" required value={dayStart} onChange={(e) => setDayStart(e.target.value)} />
          <Input label="Not after" aria-label="Not after" type="time" required value={dayEnd} onChange={(e) => setDayEnd(e.target.value)} />
        </div>
        {error && (
          <p role="alert" className="text-sm text-error">
            {error.message || 'Something went wrong. Please try again.'}{' '}
            {error.code === 'NOTHING_TO_PLAN' && (
              <Link to="/extraction" className="font-medium underline">
                Go to Extraction
              </Link>
            )}
          </p>
        )}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {replacing ? 'Replace plan' : 'Create plan'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
