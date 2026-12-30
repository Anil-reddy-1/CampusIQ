import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Plus } from 'lucide-react';
import { StudentLayout } from '../../components/layout';
import { Badge, Button, Card, Spinner } from '../../components/ui';
import { quizzesApi } from '../../services/api';
import { formatTimeAgo } from '../../utils/time';
import type { Quiz, QuizDifficulty, QuizSummary } from '../../types';
import { GenerateModal, LabelledSelect } from './GenerateModal';
import { QuizView } from './QuizView';

const DIFFICULTY_VARIANT = { easy: 'success', medium: 'warning', hard: 'error' } as const;

export function Quizzes() {
  const [params, setParams] = useSearchParams();
  const topic = params.get('topic') ?? '';
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState<Quiz | null>(null);
  const [generating, setGenerating] = useState(Boolean(topic));
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('medium');
  const [questionCount, setQuestionCount] = useState(10);

  const load = () =>
    quizzesApi.list().then(
      (list) => {
        setQuizzes(list);
        setError('');
      },
      (e) => setError(e.message)
    );

  useEffect(() => {
    load();
  }, []);

  const closeModal = () => {
    setGenerating(false);
    setParams({}, { replace: true });
  };

  const show = (quiz: Quiz) => {
    setActive(quiz);
    window.scrollTo(0, 0);
    load();
  };

  const open = async (id: string) => {
    try {
      setActive(await quizzesApi.get(id));
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Failed to open quiz');
    }
  };

  if (active) {
    return (
      <StudentLayout>
        <QuizView key={active.id} quiz={active} onSubmitted={show} onBack={() => setActive(null)} />
      </StudentLayout>
    );
  }

  const completed = quizzes?.filter((q) => q.status === 'completed') ?? [];
  const average = completed.length
    ? `${Math.round(completed.reduce((sum, q) => sum + (q.percentage ?? 0), 0) / completed.length)}%`
    : '–';

  return (
    <StudentLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap justify-between items-start gap-4">
          <div>
            <h1 className="font-headline-lg text-on-surface">Quiz Center</h1>
            <p className="text-body-md text-on-surface-variant">Quizzes made from your study materials</p>
          </div>
          <Button onClick={() => setGenerating(true)}>
            <Plus size={18} />
            New quiz
          </Button>
        </div>

        {error ? (
          <Card className="text-center">
            <p className="text-on-surface-variant mb-4">{error}</p>
            <Button variant="outline" onClick={load}>
              Try again
            </Button>
          </Card>
        ) : !quizzes ? (
          <div className="flex justify-center py-12">
            <Spinner size="lg" />
          </div>
        ) : quizzes.length === 0 ? (
          <Card className="text-center py-12">
            <h2 className="font-headline-md text-on-surface mb-2">No quizzes yet</h2>
            <p className="text-on-surface-variant">Pick a document or topic and we'll write the questions.</p>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-4">
              <Stat label="Quizzes" value={quizzes.length} />
              <Stat label="Completed" value={completed.length} />
              <Stat label="Average score" value={average} />
            </div>
            <Card>
              <ul className="space-y-3">
                {quizzes.map((quiz) => (
                  <li key={quiz.id}>
                    <button
                      type="button"
                      onClick={() => open(quiz.id)}
                      className="w-full p-4 text-left rounded-xl bg-surface-container-low hover:bg-surface-container focus-ring flex items-center justify-between gap-4"
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-semibold text-on-surface">{quiz.title}</span>
                          <Badge variant={DIFFICULTY_VARIANT[quiz.difficulty]} size="sm">
                            {quiz.difficulty}
                          </Badge>
                        </span>
                        <span className="block text-sm text-on-surface-variant">
                          {quiz.subject} · {quiz.questionCount} questions · {formatTimeAgo(quiz.createdAt)}
                        </span>
                      </span>
                      {quiz.status === 'completed' ? (
                        <span className="text-right shrink-0">
                          <span className="block text-lg font-bold text-on-surface">{Math.round(quiz.percentage ?? 0)}%</span>
                          <span className="block text-sm text-on-surface-variant">
                            {quiz.score}/{quiz.questionCount}
                          </span>
                        </span>
                      ) : (
                        <span className="shrink-0 text-sm font-medium text-primary">Start</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </div>

      {generating && (
        <GenerateModal
          title="New quiz"
          submitLabel="Generate quiz"
          initialTopic={topic}
          count={{ label: 'Questions', options: [5, 6, 7, 8, 9, 10], value: questionCount, onChange: setQuestionCount }}
          onClose={closeModal}
          onGenerate={async (source) => {
            const quiz = await quizzesApi.generate({ ...source, difficulty, questionCount });
            closeModal();
            show(quiz);
          }}
        >
          <LabelledSelect label="Difficulty" value={difficulty} onChange={(v) => setDifficulty(v as QuizDifficulty)}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </LabelledSelect>
        </GenerateModal>
      )}
    </StudentLayout>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <Card padding="sm">
      <p className="text-sm text-on-surface-variant">{label}</p>
      <p className="text-2xl font-bold text-on-surface">{value}</p>
    </Card>
  );
}
