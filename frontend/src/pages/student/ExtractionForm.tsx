import { useId, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui';
import { FORM_CONFIG, newRow, type ExtractableType, type Field, type FormValues, type Row } from './extractionFields';

interface ExtractionFormProps {
  id: string;
  type: ExtractableType;
  values: FormValues;
  /** Mark every field as needing a check. */
  highlight: boolean;
  /** Rows to show; the rest stay in `values`. */
  isShown?: (row: Row) => boolean;
  onChange: (values: FormValues) => void;
  onSubmit: () => void;
  /** Questions to answer before the rows. */
  children?: ReactNode;
}

export function ExtractionForm({ id, type, values, highlight, isShown = () => true, onChange, onSubmit, children }: ExtractionFormProps) {
  const { meta, fields, rowLabel } = FORM_CONFIG[type];

  const shown = values.rows.map((row, index) => ({ row, index })).filter(({ row }) => isShown(row));

  const updateRow = (index: number, key: string, value: string) =>
    onChange({ ...values, rows: values.rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)) });

  return (
    <form
      id={id}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-4"
    >
      {meta.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {meta.map((field) => (
            <FieldInput
              key={field.key}
              field={field}
              value={values.meta[field.key]}
              highlight={highlight}
              onChange={(v) => onChange({ ...values, meta: { ...values.meta, [field.key]: v } })}
            />
          ))}
        </div>
      )}

      {children}

      {shown.map(({ row, index }, position) => (
        <fieldset key={index} className="p-3 bg-surface-container-low rounded-lg">
          <legend className="sr-only">{`${rowLabel} ${position + 1}`}</legend>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-on-surface" aria-hidden="true">
              {rowLabel} {position + 1}
            </span>
            {shown.length > 1 && (
              <button
                type="button"
                aria-label={`Remove ${rowLabel.toLowerCase()} ${position + 1}`}
                onClick={() => onChange({ ...values, rows: values.rows.filter((_, i) => i !== index) })}
                className="p-2 rounded-lg text-on-surface-variant hover:text-error focus-ring"
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {fields.map((field) => (
              <FieldInput
                key={field.key}
                field={field}
                value={row[field.key]}
                highlight={highlight}
                onChange={(v) => updateRow(index, field.key, v)}
              />
            ))}
          </div>
        </fieldset>
      ))}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onChange({ ...values, rows: [...values.rows, newRow(type)] })}
      >
        <Plus size={16} />
        Add {rowLabel.toLowerCase()}
      </Button>
    </form>
  );
}

interface FieldInputProps {
  field: Field;
  value: string;
  highlight?: boolean;
  onChange: (value: string) => void;
}

export function FieldInput({ field, value, highlight, onChange }: FieldInputProps) {
  const id = useId();
  const className = `w-full px-3 py-2 text-sm rounded-lg border bg-surface text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 ${
    highlight ? 'border-tertiary' : 'border-outline'
  }`;

  return (
    <div>
      <label htmlFor={id} className="block text-sm text-on-surface-variant mb-1">
        {field.label}
        {field.required && <span className="text-error"> *</span>}
      </label>
      {field.type === 'select' ? (
        <select id={id} value={value} required={field.required} onChange={(e) => onChange(e.target.value)} className={className}>
          <option value="">Select…</option>
          {field.options?.map((option) => (
            <option key={option} value={option}>
              {option.charAt(0).toUpperCase() + option.slice(1)}
            </option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea
          id={id}
          value={value}
          required={field.required}
          rows={3}
          maxLength={5000}
          onChange={(e) => onChange(e.target.value)}
          className={className}
        />
      ) : (
        <input
          id={id}
          type={field.type}
          value={value}
          required={field.required}
          min={field.type === 'number' ? 0 : undefined}
          step={field.type === 'number' ? 'any' : undefined}
          maxLength={field.type === 'text' ? 255 : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={className}
        />
      )}
    </div>
  );
}
