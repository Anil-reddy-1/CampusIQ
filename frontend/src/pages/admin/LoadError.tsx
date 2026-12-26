import { Button, Card } from '../../components/ui';

/** Admin data that can't be loaded is reported, never replaced with sample values. */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Card className="text-center py-12">
      <p role="alert" className="text-on-surface-variant mb-4">
        {what} couldn't be loaded. This part of the admin area may not be available yet.
      </p>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </Card>
  );
}
