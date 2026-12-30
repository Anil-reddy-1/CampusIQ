import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Calendar, CheckCircle, Link as LinkIcon } from 'lucide-react';
import { toast } from 'react-toastify';
import { Button, Card, Spinner } from '../../components/ui';
import { calendarApi } from '../../services/api';
import type { CalendarStatus } from '../../types';
import { formatTimeAgo } from '../../utils/time';

const POLL_MS = 2000;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function CalendarCard() {
  const [status, setStatus] = useState<CalendarStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'connect' | 'resync' | 'disconnect' | null>(null);

  const load = useCallback(
    () =>
      calendarApi.getStatus().then(
        (result) => {
          setStatus(result);
          setError('');
        },
        (e) => setError(e.message || 'Failed to load the calendar connection')
      ),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  // Follow a background sync until it finishes.
  useEffect(() => {
    if (!status?.syncing) return;
    const timer = setTimeout(load, POLL_MS);
    return () => clearTimeout(timer);
  }, [status, load]);

  const run = async (name: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(name);
    try {
      await action();
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Something went wrong. Please try again.');
    }
    await load();
    setBusy(null);
  };

  const connect = async () => {
    setBusy('connect');
    try {
      window.location.assign(await calendarApi.getConnectUrl());
    } catch (e) {
      toast.error((e as { message?: string }).message || 'Could not start connecting. Please try again.');
      setBusy(null);
    }
  };

  const resync = () =>
    run('resync', async () => {
      const { eventsCreated, eventsUpdated, eventsDeleted, eventsFailed } = await calendarApi.resync();
      if (eventsFailed > 0) toast.error(`${plural(eventsFailed, 'event')} could not be synced.`);
      else toast.success(`${plural(eventsCreated + eventsUpdated + eventsDeleted, 'event')} synced.`);
    });

  const disconnect = () =>
    run('disconnect', async () => {
      const { revoked } = await calendarApi.disconnect();
      if (revoked) toast.success('Google Calendar disconnected. Events already there are kept.');
      else toast.warning('Disconnected, but Google could not be told. You can also remove CampusIQ in your Google account settings.');
    });

  const connectButton = (label: string) => (
    <Button onClick={connect} loading={busy === 'connect'} disabled={busy !== null}>
      {busy !== 'connect' && <LinkIcon size={18} />}
      {label}
    </Button>
  );

  const disconnectButton = (
    <Button variant="outline" onClick={disconnect} loading={busy === 'disconnect'} disabled={busy !== null}>
      Disconnect
    </Button>
  );

  const body = () => {
    if (!status) {
      return error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-body-md text-on-surface-variant">{error}</p>
          <Button variant="outline" onClick={load}>Try again</Button>
        </div>
      ) : (
        <Spinner />
      );
    }
    if (status.status === 'active') {
      const pending = status.pending ?? 0;
      return (
        <div className="space-y-4">
          <div className="p-4 bg-secondary-light rounded-xl flex items-start gap-3">
            <CheckCircle className="text-secondary flex-shrink-0" size={20} />
            <div className="flex-1" aria-live="polite">
              <h3 className="font-label-md font-bold text-on-surface mb-1">Connected</h3>
              <p className="text-body-sm text-on-surface-variant">
                Classes, exams and deadlines go to your &ldquo;{status.calendarName}&rdquo; calendar, using{' '}
                {status.timezone?.replaceAll('_', ' ')} time.
              </p>
              <p className="text-body-sm text-on-surface-variant mt-1">
                {status.syncing
                  ? `Syncing… ${plural(pending, 'change')} left`
                  : pending > 0
                    ? `${plural(pending, 'change')} not synced yet`
                    : status.lastSyncedAt
                      ? `Up to date. Last synced ${formatTimeAgo(status.lastSyncedAt)}.`
                      : 'Up to date.'}
              </p>
            </div>
          </div>
          {status.lastError && !status.syncing && (
            <p role="alert" className="text-body-sm text-error">{status.lastError}</p>
          )}
          <p className="text-body-sm text-on-surface-variant">
            Changes you make in Google Calendar are not copied back, and Resync replaces them.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={resync} loading={busy === 'resync'} disabled={busy !== null}>
              Resync
            </Button>
            {disconnectButton}
          </div>
        </div>
      );
    }
    if (status.status === 'expired') {
      return (
        <div className="space-y-4">
          <div role="alert" className="flex items-start gap-3">
            <AlertCircle className="text-error flex-shrink-0" size={20} />
            <p className="text-body-md text-on-surface">
              CampusIQ lost access to your Google Calendar, so new changes are not being synced. Reconnect to catch up.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {connectButton('Reconnect Google Calendar')}
            {disconnectButton}
          </div>
        </div>
      );
    }
    if (!status.configured) {
      return (
        <p className="text-body-md text-on-surface-variant">Google Calendar is not available on this server yet.</p>
      );
    }
    return (
      <div className="space-y-4">
        <p className="text-body-md text-on-surface-variant">
          Add your classes, exams and deadlines to a separate CampusIQ calendar in your Google account. CampusIQ cannot
          see your other calendars.
        </p>
        {connectButton('Connect Google Calendar')}
      </div>
    );
  };

  return (
    <Card>
      <div className="flex items-center gap-4 mb-6">
        <Calendar size={24} className="text-primary" />
        <h2 className="font-headline-md text-on-surface">Google Calendar</h2>
      </div>
      {body()}
    </Card>
  );
}
