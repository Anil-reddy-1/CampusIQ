import { useState } from 'react';
import { toast } from 'react-toastify';
import { ArrowLeft, CheckCircle, XCircle } from 'lucide-react';
import { Button, Card } from '../../components/ui';
import { quizzesApi } from '../../services/api';
import type { Quiz, QuizResult } from '../../types';

interface QuizViewProps {
  quiz: Quiz;
  onSubmitted: (quiz: Quiz) => void;
  onBack: () => void;
}

/** Take a quiz, or see its results once submitted. */
export function QuizView({ quiz, onSubmitted, onBack }: QuizViewProps) {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft size={16} />
          All quizzes
        </Button>
        <h1 className="font-headline-lg text-on-surface mt-2">{quiz.title}</h1>
        <p className="text-sm text-on-surface-variant">
          {quiz.subject} · {quiz.difficulty} · {quiz.questionCount} questions
        </p>
      </div>
      {quiz.results ? <Results quiz={quiz} results={quiz.results} /> : <Questions quiz={quiz} onSubmitted={onSubmitted} />}
    </div>
  );
}

function Questions({ quiz, onSubmitted }: { quiz: Quiz; onSubmitted: (quiz: Quiz) => void }) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const answered = Object.keys(answers).length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing = quiz.questions.length - answered;
    if (missing > 0 && !window.confirm(`${missing} unanswered will count as wrong. Submit anyway?`)) return;
    setSubmitting(true);
    try {
      const list = Object.entries(answers).map(([questionId, selectedAnswer]) => ({ questionId, selectedAnswer }));
      onSubmitted(await quizzesApi.submit(quiz.id, list));
    } catch (err) {
      toast.error((err as { message?: string }).message || 'Failed to submit quiz');
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {quiz.questions.map((question, index) => (
        <Card key={question.id}>
          <fieldset>
            <legend className="text-base font-medium text-on-surface mb-4">
              {index + 1}. {question.questionText}
            </legend>
            <div className="space-y-2">
              {question.options.map((option, i) => (
                <label
                  key={i}
                  className={`flex items-start gap-3 p-3 rounded-xl cursor-pointer text-sm text-on-surface ${
                    answers[question.id] === i ? 'bg-primary-light' : 'bg-surface-container-low hover:bg-surface-container'
                  }`}
                >
                  <input
                    type="radio"
                    name={question.id}
                    checked={answers[question.id] === i}
                    onChange={() => setAnswers((a) => ({ ...a, [question.id]: i }))}
                    className="mt-0.5"
                  />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
        </Card>
      ))}
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-on-surface-variant">
          {answered} of {quiz.questions.length} answered. You can submit once.
        </p>
        <Button type="submit" loading={submitting} disabled={answered === 0}>
          Submit quiz
        </Button>
      </div>
    </form>
  );
}

function Results({ quiz, results }: { quiz: Quiz; results: QuizResult[] }) {
  const isWeak = quiz.weakTopics?.some((t) => t.toLowerCase() === quiz.subject.trim().toLowerCase());

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-3xl font-bold text-on-surface">{Math.round(quiz.percentage ?? 0)}%</p>
        <p className="text-sm text-on-surface-variant">
          {quiz.score} of {results.length} correct
        </p>
        {isWeak && (
          <p className="text-sm text-tertiary mt-3">
            {quiz.subject} is on your weak topics list. It clears as your scores improve.
          </p>
        )}
      </Card>
      {results.map((result, index) => (
        <Card key={result.questionId}>
          <h2 className="flex items-start gap-2 text-base font-medium text-on-surface mb-3">
            {result.isCorrect ? (
              <CheckCircle size={20} className="text-secondary shrink-0 mt-0.5" aria-label="Correct" />
            ) : (
              <XCircle size={20} className="text-error shrink-0 mt-0.5" aria-label="Incorrect" />
            )}
            {index + 1}. {result.questionText}
          </h2>
          <ul className="space-y-2 text-sm text-on-surface">
            {result.options.map((option, i) => {
              const correct = i === result.correctAnswer;
              const chosen = i === result.selectedAnswer;
              return (
                <li
                  key={i}
                  className={`flex justify-between gap-3 p-3 rounded-xl ${
                    correct ? 'bg-success-light' : chosen ? 'bg-error-container' : 'bg-surface-container-low'
                  }`}
                >
                  {option}
                  {(correct || chosen) && (
                    <span className="shrink-0 font-medium">
                      {correct ? (chosen ? 'Your answer, correct' : 'Correct answer') : 'Your answer'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {result.selectedAnswer === null && <p className="text-sm text-on-surface-variant mt-3">You didn't answer this.</p>}
          <p className="text-sm text-on-surface-variant mt-3">{result.explanation}</p>
        </Card>
      ))}
    </div>
  );
}
