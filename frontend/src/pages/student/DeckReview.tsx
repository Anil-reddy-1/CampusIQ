import { useState } from 'react';
import { toast } from 'react-toastify';
import { ArrowLeft } from 'lucide-react';
import { Button, Card } from '../../components/ui';
import { flashcardsApi } from '../../services/api';
import type { FlashcardDeckDetail, FlashcardOutcome } from '../../types';

const OUTCOMES: { outcome: FlashcardOutcome; label: string; next: string }[] = [
  { outcome: 'hard', label: 'Hard', next: '1 day' },
  { outcome: 'medium', label: 'Medium', next: '3 days' },
  { outcome: 'easy', label: 'Easy', next: '7 days' },
];

interface DeckReviewProps {
  deck: FlashcardDeckDetail;
  onBack: () => void;
}

/** Go through the cards that are due, one at a time. */
export function DeckReview({ deck, onBack }: DeckReviewProps) {
  const [cards] = useState(() => deck.cards.filter((c) => c.due));
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const card = cards[index];

  const rate = async (outcome: FlashcardOutcome) => {
    setSaving(true);
    try {
      await flashcardsApi.review(deck.id, card.id, outcome);
      setIndex((i) => i + 1);
      setRevealed(false);
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Failed to save review');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft size={16} />
          All decks
        </Button>
        <h1 className="font-headline-lg text-on-surface mt-2">{deck.title}</h1>
        {card && (
          <p className="text-sm text-on-surface-variant">
            Card {index + 1} of {cards.length}
          </p>
        )}
      </div>

      {card ? (
        <Card padding="lg">
          <div className="min-h-48 flex flex-col justify-center text-center" aria-live="polite">
            <p className="text-lg font-medium text-on-surface">{card.front}</p>
            {revealed && (
              <p className="text-base text-on-surface-variant mt-6 pt-6 border-t border-outline">{card.back}</p>
            )}
          </div>
          <div className="mt-8">
            {revealed ? (
              <>
                <p className="text-sm text-on-surface-variant text-center mb-3">How well did you know it?</p>
                <div className="grid grid-cols-3 gap-3">
                  {OUTCOMES.map(({ outcome, label, next }) => (
                    <button
                      key={outcome}
                      type="button"
                      disabled={saving}
                      onClick={() => rate(outcome)}
                      className="py-2.5 rounded-xl border border-outline text-sm font-medium text-on-surface hover:bg-surface-container-low focus-ring disabled:opacity-50"
                    >
                      {label}
                      <span className="block text-xs font-normal text-on-surface-variant">{next}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <Button fullWidth autoFocus onClick={() => setRevealed(true)}>
                Show answer
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <Card className="text-center py-12">
          <h2 className="font-headline-md text-on-surface mb-2">You're done for now</h2>
          <p className="text-on-surface-variant mb-6">Cards come back when they're due for another look.</p>
          <Button onClick={onBack}>Back to decks</Button>
        </Card>
      )}
    </div>
  );
}
