import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BookOpen, Calendar, CheckCircle, Clock, FileText, MapPin, Upload } from 'lucide-react';
import { StudentLayout } from '../../components/layout';
import { Badge, Button, Card, Spinner } from '../../components/ui';
import { analyticsApi } from '../../services/api';
import { formatDate, formatHours, formatTimeAgo } from '../../utils/time';
import type { CalendarSummary, DashboardAnalytics, RecentExtraction, ScheduleItem, UpcomingItem } from '../../types';
import { PerformanceTable, WeekChart } from './DashboardCharts';
import { WeakTopics } from './WeakTopics';

const DOCUMENT_LABELS: Record<string, string> = {
  timetable: 'Timetable',
  result: 'Results',
  exam_schedule: 'Exam schedule',
  deadline: 'Deadlines',
};

const STATUS: Record<string, { label: string; variant: 'success' | 'warning' | 'error' | 'neutral' }> = {
  confirmed: { label: 'Confirmed', variant: 'success' },
  needs_review: { label: 'Needs review', variant: 'warning' },
  failed: { label: 'Failed', variant: 'error' },
};

function CalendarBanner({ calendar }: { calendar: CalendarSummary }) {
  if (calendar.status === 'active') {
    return (
      <p className="flex items-center gap-2 text-sm text-on-surface-variant">
        <CheckCircle size={16} className="text-secondary" />
        Google Calendar connected.{' '}
        <Link to="/settings" className="font-medium text-primary underline">
          Manage
        </Link>
      </p>
    );
  }
  const expired = calendar.status === 'expired';
  if (!calendar.configured && !expired) return null;
  return (
    <Card variant="glass" className="gradient-primary p-6 relative overflow-hidden border-0">
      <div className="absolute right-0 top-0 opacity-10 pointer-events-none">
        <span className="material-symbols-outlined text-[120px]">calendar_today</span>
      </div>
      <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="text-center md:text-left">
          <h2 className="font-headline-md font-semibold text-on-primary mb-1">
            {expired ? 'Google Calendar needs reconnecting' : 'Sync Your Academic Life'}
          </h2>
          <p className="text-body-md text-white opacity-90">
            {expired
              ? 'New changes are not reaching your calendar.'
              : 'Connect Google Calendar to see your classes, exams and deadlines there.'}
          </p>
        </div>
        <Link to="/settings">
          <Button variant="secondary" size="lg">
            <Calendar size={18} />
            {expired ? 'Reconnect' : 'Connect Google Calendar'}
          </Button>
        </Link>
      </div>
    </Card>
  );
}

export function Dashboard() {
  const [data, setData] = useState<DashboardAnalytics | null>(null);
  const [error, setError] = useState('');

  const load = () =>
    analyticsApi.getDashboard().then(
      (result) => {
        setData(result);
        setError('');
      },
      (e) => setError(e.message || 'Failed to load the dashboard')
    );

  useEffect(() => {
    load();
  }, []);

  if (!data) {
    return (
      <StudentLayout>
        {error ? (
          <div className="text-center py-12">
            <AlertCircle className="w-12 h-12 text-error mx-auto mb-4" />
            <p className="text-on-surface-variant mb-4">{error}</p>
            <Button onClick={load}>Try again</Button>
          </div>
        ) : (
          <div className="flex items-center justify-center h-64">
            <Spinner size="lg" />
          </div>
        )}
      </StudentLayout>
    );
  }

  const { streak, week } = data;

  return (
    <StudentLayout>
      <div className="space-y-6">
        <CalendarBanner calendar={data.calendar} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <Section title="Next 7 days" link={{ to: '/planner', label: 'Study planner' }}>
              {data.schedule.length > 0 ? (
                <ul className="space-y-3">
                  {data.schedule.map((item) => (
                    <ScheduleRow key={`${item.kind}-${item.date}-${item.startTime}-${item.title}`} item={item} today={data.today} />
                  ))}
                </ul>
              ) : (
                <Empty to="/extraction" action="Upload a timetable">
                  No classes or study sessions coming up.
                </Empty>
              )}
            </Section>

            <Section title="Exams and deadlines" link={{ to: '/schedule?tab=exams', label: 'My schedule' }}>
              {data.upcoming.length > 0 ? (
                <ul className="space-y-3">
                  {data.upcoming.map((item) => (
                    <UpcomingRow key={item.id} item={item} />
                  ))}
                </ul>
              ) : (
                <Empty to="/extraction" action="Upload an exam schedule">
                  Nothing due.
                </Empty>
              )}
            </Section>

            <Section title="Subject performance">
              {data.subjectPerformance.length > 0 ? (
                <PerformanceTable subjects={data.subjectPerformance} />
              ) : (
                <Empty to="/quizzes" action="Take a quiz">
                  Quiz scores and exam results appear here.
                </Empty>
              )}
            </Section>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <Section title="This week">
              <div className="grid grid-cols-2 gap-4 mb-5">
                <Stat label="Study time" value={formatHours(week.minutes)} note={`${formatHours(week.lastWeekMinutes)} last week`} />
                <Stat
                  label="Study streak"
                  value={`${streak.current} ${streak.current === 1 ? 'day' : 'days'}`}
                  note={`Longest: ${streak.longest}`}
                />
              </div>
              <WeekChart days={week.days} today={data.today} />
              <p className="text-xs text-on-surface-variant mt-4">
                Time comes from completed planner sessions. Quizzes and flashcard reviews also count towards your streak.
              </p>
            </Section>

            <Section title="Weak topics">
              <WeakTopics topics={data.weakTopics} />
            </Section>

            <Section title="Recent extractions" link={{ to: '/extraction', label: 'Extraction' }}>
              {data.recentExtractions.length > 0 ? (
                <ul className="space-y-3">
                  {data.recentExtractions.map((extraction) => (
                    <ExtractionRow key={extraction.id} extraction={extraction} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-on-surface-variant">Nothing uploaded yet.</p>
              )}
              <Link to="/extraction">
                <Button variant="outline" fullWidth className="mt-5">
                  <Upload size={18} />
                  Upload document
                </Button>
              </Link>
            </Section>
          </div>
        </div>
      </div>
    </StudentLayout>
  );
}

function Section({ title, link, children }: { title: string; link?: { to: string; label: string }; children: ReactNode }) {
  return (
    <Card>
      <div className="flex justify-between items-center gap-4 mb-5">
        <h2 className="font-headline-md text-on-surface font-semibold">{title}</h2>
        {link && (
          <Link to={link.to} className="text-primary text-sm font-medium hover:underline">
            {link.label} →
          </Link>
        )}
      </div>
      {children}
    </Card>
  );
}

function Empty({ to, action, children }: { to: string; action: string; children: ReactNode }) {
  return (
    <p className="text-sm text-on-surface-variant">
      {children}{' '}
      <Link to={to} className="font-medium text-primary hover:underline">
        {action}
      </Link>
    </p>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <p className="text-sm text-on-surface-variant">{label}</p>
      <p className="text-2xl font-bold text-on-surface">{value}</p>
      <p className="text-xs text-on-surface-variant">{note}</p>
    </div>
  );
}

function DateTile({ date }: { date: string }) {
  return (
    <span className="flex flex-col items-center justify-center w-12 h-12 rounded-xl bg-primary-light text-primary shrink-0">
      <span className="font-bold text-xs">{formatDate(date, { weekday: 'short' })}</span>
      <span className="text-lg leading-tight">{formatDate(date, { day: 'numeric' })}</span>
    </span>
  );
}

function ScheduleRow({ item, today }: { item: ScheduleItem; today: string }) {
  return (
    <li className="flex items-start gap-4 p-3.5 rounded-xl bg-surface-container-low">
      <DateTile date={item.date} />
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-on-surface break-words">{item.title}</p>
        <p className="text-sm text-on-surface-variant flex flex-wrap items-center gap-3 mt-1">
          <span className="flex items-center gap-1.5">
            <Clock size={14} />
            {item.date === today && 'Today, '}
            {item.startTime}–{item.endTime}
          </span>
          {item.location && (
            <span className="flex items-center gap-1.5">
              <MapPin size={14} />
              {item.location}
            </span>
          )}
        </p>
        {item.detail && <p className="text-sm text-on-surface-variant mt-1">{item.detail}</p>}
      </div>
      <Badge size="sm" variant={item.kind === 'study' ? 'info' : 'neutral'}>
        {item.kind === 'study' ? 'Study' : 'Class'}
      </Badge>
    </li>
  );
}

function UpcomingRow({ item }: { item: UpcomingItem }) {
  const left = item.daysLeft === 0 ? 'Today' : item.daysLeft === 1 ? 'Tomorrow' : `${item.daysLeft} days`;
  return (
    <li className="flex items-center gap-4 p-3.5 rounded-xl bg-surface-container-low">
      <span className="p-2.5 rounded-xl bg-primary-light text-primary shrink-0">
        {item.kind === 'exam' ? <BookOpen size={20} /> : <FileText size={20} />}
      </span>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-on-surface break-words">{item.title}</p>
        <p className="text-sm text-on-surface-variant">
          {item.kind === 'exam' ? 'Exam' : item.subject || 'Deadline'} ·{' '}
          {formatDate(item.date, { day: 'numeric', month: 'short' })}
          {item.time && `, ${item.time}`}
        </p>
      </div>
      <Badge variant={item.daysLeft <= 3 ? 'error' : item.daysLeft <= 7 ? 'warning' : 'neutral'}>{left}</Badge>
    </li>
  );
}

function ExtractionRow({ extraction }: { extraction: RecentExtraction }) {
  const status = STATUS[extraction.status] ?? { label: 'Processing', variant: 'neutral' as const };
  return (
    <li className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-semibold text-on-surface truncate">{extraction.fileName}</p>
        <p className="text-sm text-on-surface-variant">
          {DOCUMENT_LABELS[extraction.documentType] ?? 'Document'} · {formatTimeAgo(extraction.uploadedAt)}
        </p>
      </div>
      <span className="flex items-center gap-3 shrink-0">
        <Badge variant={status.variant}>{status.label}</Badge>
        {['needs_review', 'pending', 'processing'].includes(extraction.status) && (
          <Link to={`/extraction?job=${extraction.id}`} className="text-sm font-medium text-primary hover:underline">
            Open<span className="sr-only"> {extraction.fileName}</span>
          </Link>
        )}
      </span>
    </li>
  );
}
