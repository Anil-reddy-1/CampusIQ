import { NONE, type Answers, type ChoiceGroup } from './choiceGroups';

interface TimetableChoicesProps {
  groups: ChoiceGroup[];
  answers: Answers;
  onChange: (answers: Answers) => void;
}

/** Asks once per elective or lab batch, so only the student's own classes are saved. */
export function TimetableChoices({ groups, answers, onChange }: TimetableChoicesProps) {
  const unanswered = groups.some((group) => answers[group.key] === undefined);

  return (
    <section aria-labelledby="choices-heading" className="p-4 rounded-xl bg-primary-light space-y-4">
      <div>
        <h4 id="choices-heading" className="font-semibold text-on-surface">
          Your choices
        </h4>
        <p className="text-sm text-on-surface-variant">
          Some slots are shared. Choose what you attend and only those classes are saved.
        </p>
      </div>
      {groups.map((group) => (
        <fieldset key={group.key}>
          <legend className="text-sm font-medium text-on-surface mb-1">
            {group.label}
            <span className="text-error"> *</span>
          </legend>
          {[...group.options, { key: NONE, label: 'None of these' }].map((option) => (
            <label key={option.key} className="flex items-center gap-2 py-1 text-sm text-on-surface cursor-pointer">
              <input
                type="radio"
                name={`choice-${group.key}`}
                required
                checked={answers[group.key] === option.key}
                onChange={() => onChange({ ...answers, [group.key]: option.key })}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
      ))}
      {unanswered && (
        <p className="text-sm text-on-surface-variant">Classes in shared slots appear below once you choose.</p>
      )}
    </section>
  );
}
