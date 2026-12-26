import { Link } from 'react-router-dom';
import { Badge } from '../../components/ui';
import type { WeakSubject } from '../../types';

const SEVERITY = {
  high: { label: 'Needs work', variant: 'error' },
  medium: { label: 'Weak', variant: 'warning' },
  low: { label: 'Watch', variant: 'neutral' },
} as const;

function evidence({ quizAccuracy, resultPercentage }: WeakSubject): string {
  return [
    quizAccuracy !== null && `Quizzes ${Math.round(quizAccuracy)}%`,
    resultPercentage !== null && `Exams ${Math.round(resultPercentage)}%`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Weak subjects with a way to practise each one. */
export function WeakTopics({ topics }: { topics: WeakSubject[] }) {
  if (topics.length === 0) {
    return (
      <p className="text-sm text-on-surface-variant">
        None right now. Subjects appear here when exam marks are below 50%, or quizzes average below 60% over at least three.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {topics.map((topic) => (
        <li key={topic.subject} className="p-3 rounded-xl bg-surface-container-low">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-on-surface break-words">{topic.subject}</p>
              <p className="text-xs text-on-surface-variant mt-0.5">{evidence(topic)}</p>
            </div>
            <Badge variant={SEVERITY[topic.severity].variant}>{SEVERITY[topic.severity].label}</Badge>
          </div>
          <div className="flex gap-4 mt-2 text-sm font-medium text-primary">
            <Link to={`/quizzes?topic=${encodeURIComponent(topic.subject)}`} className="hover:underline">
              Practice quiz
            </Link>
            <Link to={`/flashcards?topic=${encodeURIComponent(topic.subject)}`} className="hover:underline">
              Make flashcards
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
