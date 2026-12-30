import { useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { Mail } from 'lucide-react';
import { AuthLayout } from '../components/layout';
import { Button, Card } from '../components/ui';
import { useAuth } from '../context/AuthContext';

/** Shown to signed-in users until they confirm their email address; the API refuses them before that. */
export function VerifyEmail() {
  const { firebaseUser, refreshUser, logout } = useAuth();
  const [busy, setBusy] = useState<'check' | 'send' | null>(null);
  const [message, setMessage] = useState('');

  const run = async (action: 'check' | 'send', task: () => Promise<string>) => {
    setBusy(action);
    setMessage('');
    try {
      setMessage(await task());
    } catch (error) {
      const tooMany = (error as { code?: string }).code === 'auth/too-many-requests';
      setMessage(tooMany ? 'Too many attempts. Please wait a few minutes.' : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <AuthLayout>
      <Card className="w-full max-w-md text-center shadow-xl">
        <Mail size={36} className="mx-auto mb-4 text-primary" />
        <h1 className="text-headline-lg text-on-surface font-bold mb-2">Verify your email</h1>
        <p className="text-body-md text-on-surface-variant mb-6">
          We sent a link to <strong className="text-on-surface">{firebaseUser?.email}</strong>. Open it, then come back
          here. Check your spam folder if you can't find it.
        </p>
        <div className="space-y-3">
          <Button
            fullWidth
            loading={busy === 'check'}
            disabled={busy !== null}
            onClick={() => run('check', async () => ((await refreshUser()) ? '' : 'Your email is not verified yet.'))}
          >
            I've verified my email
          </Button>
          <Button
            fullWidth
            variant="outline"
            loading={busy === 'send'}
            disabled={busy !== null}
            onClick={() =>
              run('send', async () => {
                if (firebaseUser) await sendEmailVerification(firebaseUser);
                return 'A new link is on its way.';
              })
            }
          >
            Send the link again
          </Button>
          <Button fullWidth variant="ghost" onClick={logout}>
            Sign out
          </Button>
        </div>
        <p role="status" className="mt-4 text-sm text-on-surface-variant">
          {message}
        </p>
      </Card>
    </AuthLayout>
  );
}
