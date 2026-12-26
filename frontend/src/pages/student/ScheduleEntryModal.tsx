import { useState } from 'react';
import { Button, Modal } from '../../components/ui';
import { FieldInput } from './ExtractionForm';
import { toApiValue, toInputText, type Field } from './extractionFields';

interface ScheduleEntryModalProps {
  title: string;
  note?: string;
  fields: Field[];
  /** API values by field key: the current ones, or the starting ones when adding. */
  record: Record<string, unknown>;
  adding?: boolean;
  /** Why the values can't be saved, if they can't. */
  check?: (values: Record<string, string>) => string | undefined;
  /** Receives only the changed fields, or all of them when adding. */
  onSave: (values: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
  onClose: () => void;
}

export function ScheduleEntryModal({ title, note, fields, record, adding = false, check, onSave, onDelete, onClose }: ScheduleEntryModalProps) {
  const [initial] = useState(() => Object.fromEntries(fields.map((f) => [f.key, toInputText(f, record[f.key])])));
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const blank = fields.find((f) => f.required && !values[f.key].trim());
    const problem = blank ? `${blank.label} is required.` : check?.(values);
    if (problem) return setError(problem);
    const changed = fields.filter((f) => adding || values[f.key] !== initial[f.key]);
    if (changed.length === 0) return onClose();

    setSaving(true);
    setError('');
    try {
      await onSave(Object.fromEntries(changed.map((f) => [f.key, toApiValue(f, values[f.key])])));
    } catch (err) {
      setError((err as { message?: string }).message || 'Something went wrong. Please try again.');
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-4">
        {note && <p className="text-sm text-on-surface-variant">{note}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fields.map((field) => (
            <div key={field.key} style={field.type === 'textarea' ? { gridColumn: '1 / -1' } : undefined}>
              <FieldInput
                field={field}
                value={values[field.key]}
                onChange={(value) => setValues((current) => ({ ...current, [field.key]: value }))}
              />
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3 pt-2">
          {onDelete && (
            <Button type="button" variant="ghost" onClick={onDelete} disabled={saving} className="mr-auto">
              Delete
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {adding ? 'Add' : 'Save'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
