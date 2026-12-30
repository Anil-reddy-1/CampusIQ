import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, Input, Modal } from '../../components/ui';
import { documentsApi } from '../../services/api';
import type { Document, StudySource } from '../../types';

interface GenerateModalProps {
  title: string;
  submitLabel: string;
  /** Prefills the topic, for example from a weak topic. */
  initialTopic?: string;
  count: { label: string; options: number[]; value: number; onChange: (value: number) => void };
  /** Extra fields, such as difficulty. */
  children?: ReactNode;
  onClose: () => void;
  /** Rejects with a message to show in the form. */
  onGenerate: (source: StudySource) => Promise<void>;
}

const selectClass =
  'w-full px-4 py-2.5 text-sm rounded-xl border border-outline bg-surface text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40';

export function GenerateModal({ title, submitLabel, initialTopic = '', count, children, onClose, onGenerate }: GenerateModalProps) {
  const [documents, setDocuments] = useState<Document[] | null>(null);
  const [documentId, setDocumentId] = useState('');
  const [topic, setTopic] = useState(initialTopic);
  const [subject, setSubject] = useState(initialTopic);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    documentsApi.list({ status: 'ready' }).then(setDocuments, (e) => {
      setDocuments([]);
      setError(e.message);
    });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onGenerate({
        documentId: documentId || undefined,
        topic: topic.trim() || undefined,
        subject: subject.trim() || undefined,
      });
    } catch (err) {
      setError((err as { message?: string }).message || 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  const noDocuments = documents?.length === 0 && !error;

  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title={title} showCloseButton={!busy}>
      {noDocuments ? (
        <div className="space-y-4">
          <p className="text-sm text-on-surface-variant">
            These are made from your own notes and slides. Upload a document first.
          </p>
          <Link to="/documents" className="text-sm font-medium text-primary hover:underline">
            Go to Documents
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <LabelledSelect label="Source" value={documentId} onChange={setDocumentId}>
            <option value="">All my documents</option>
            {documents?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </LabelledSelect>
          <Input
            label={documentId ? 'Topic (optional)' : 'Topic'}
            aria-label="Topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            required={!documentId}
            maxLength={200}
            placeholder="e.g. Database normalization"
          />
          <Input
            label="Subject (optional)"
            aria-label="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={255}
            helperText="Used to track weak topics. Leave blank to detect it."
          />
          {children}
          <LabelledSelect label={count.label} value={String(count.value)} onChange={(v) => count.onChange(Number(v))}>
            {count.options.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </LabelledSelect>

          {error && (
            <p role="alert" className="text-sm text-error">
              {error}
            </p>
          )}
          {busy && (
            <p role="status" className="text-sm text-on-surface-variant">
              Reading your materials. This can take up to a minute.
            </p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!documents}>
              {submitLabel}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

interface LabelledSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}

export function LabelledSelect({ label, value, onChange, children }: LabelledSelectProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm text-on-surface font-medium mb-1.5">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        {children}
      </select>
    </div>
  );
}
