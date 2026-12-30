import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { StudentLayout } from '../../components/layout';
import { Spinner } from '../../components/ui';
import { calendarApi } from '../../services/api';

/** Where Google sends the student after the consent page. */
export function CalendarCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // The code works once, and development mode runs effects twice.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const finish = async () => {
      const code = params.get('code');
      const state = params.get('state');
      if (!code || !state) {
        toast.info('Google Calendar was not connected.');
      } else {
        try {
          await calendarApi.finishConnect(code, state);
          toast.success('Google Calendar connected. Your schedule is being added.');
        } catch (e) {
          toast.error((e as { message?: string }).message || 'Google Calendar could not be connected.');
        }
      }
      navigate('/settings', { replace: true });
    };
    finish();
  }, [params, navigate]);

  return (
    <StudentLayout>
      <div className="flex flex-col items-center justify-center h-64 gap-3" role="status">
        <Spinner size="lg" />
        <p className="text-body-md text-on-surface-variant">Connecting Google Calendar…</p>
      </div>
    </StudentLayout>
  );
}
