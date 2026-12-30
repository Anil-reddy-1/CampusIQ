import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Plus, Trash2 } from 'lucide-react';
import { StudentLayout } from '../../components/layout';
import { Button, Card, Spinner } from '../../components/ui';
import { flashcardsApi } from '../../services/api';
import { formatTimeAgo } from '../../utils/time';
import type { FlashcardDeck, FlashcardDeckDetail } from '../../types';
import { DeckReview } from './DeckReview';
import { GenerateModal } from './GenerateModal';

export function Flashcards() {
  const [params, setParams] = useSearchParams();
  const topic = params.get('topic') ?? '';
  const [decks, setDecks] = useState<FlashcardDeck[] | null>(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState<FlashcardDeckDetail | null>(null);
  const [generating, setGenerating] = useState(Boolean(topic));
  const [cardCount, setCardCount] = useState(15);

  const load = () =>
    flashcardsApi.list().then(
      (list) => {
        setDecks(list);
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

  const open = async (id: string) => {
    try {
      setActive(await flashcardsApi.get(id));
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Failed to open deck');
    }
  };

  const remove = async (deck: FlashcardDeck) => {
    if (!window.confirm(`Delete "${deck.title}" and its ${deck.cardCount} cards?`)) return;
    try {
      await flashcardsApi.delete(deck.id);
      load();
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Failed to delete deck');
    }
  };

  if (active) {
    return (
      <StudentLayout>
        <DeckReview
          key={active.id}
          deck={active}
          onBack={() => {
            setActive(null);
            load();
          }}
        />
      </StudentLayout>
    );
  }

  return (
    <StudentLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap justify-between items-start gap-4">
          <div>
            <h1 className="font-headline-lg text-on-surface">Flashcards</h1>
            <p className="text-body-md text-on-surface-variant">
              Made from your materials. Rate each card and it returns in 1, 3 or 7 days.
            </p>
          </div>
          <Button onClick={() => setGenerating(true)}>
            <Plus size={18} />
            New deck
          </Button>
        </div>

        {error ? (
          <Card className="text-center">
            <p className="text-on-surface-variant mb-4">{error}</p>
            <Button variant="outline" onClick={load}>
              Try again
            </Button>
          </Card>
        ) : !decks ? (
          <div className="flex justify-center py-12">
            <Spinner size="lg" />
          </div>
        ) : decks.length === 0 ? (
          <Card className="text-center py-12">
            <h2 className="font-headline-md text-on-surface mb-2">No decks yet</h2>
            <p className="text-on-surface-variant">Pick a document or topic and we'll write the cards.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {decks.map((deck) => (
              <Card key={deck.id} className="flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-headline-md text-on-surface">{deck.title}</h2>
                  <button
                    type="button"
                    aria-label={`Delete ${deck.title}`}
                    onClick={() => remove(deck)}
                    className="p-2 rounded-lg text-on-surface-variant hover:text-error focus-ring"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
                <p className="text-sm text-on-surface-variant mt-1">
                  {deck.subject} · {deck.cardCount} cards · {deck.masteredCards} rated easy
                </p>
                <p className="text-sm text-on-surface-variant mt-1 mb-4">
                  {deck.lastReviewedAt ? `Last reviewed ${formatTimeAgo(deck.lastReviewedAt)}` : 'Not reviewed yet'}
                </p>
                <Button className="mt-auto" disabled={deck.cardsToReview === 0} onClick={() => open(deck.id)}>
                  {deck.cardsToReview > 0 ? `Review ${deck.cardsToReview} due` : 'Nothing due'}
                </Button>
              </Card>
            ))}
          </div>
        )}
      </div>

      {generating && (
        <GenerateModal
          title="New flashcard deck"
          submitLabel="Generate deck"
          initialTopic={topic}
          count={{ label: 'Cards', options: [10, 15, 20], value: cardCount, onChange: setCardCount }}
          onClose={closeModal}
          onGenerate={async (source) => {
            const deck = await flashcardsApi.generate({ ...source, cardCount });
            closeModal();
            setActive(deck);
          }}
        />
      )}
    </StudentLayout>
  );
}
