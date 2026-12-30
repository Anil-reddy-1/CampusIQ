import type { DashboardAnalytics, SubjectPerformance as Performance } from '../../types';
import { formatDate, formatHours } from '../../utils/time';

const BAR_AREA_PX = 64;

/** Study time for each day of this week, Monday to Sunday. */
export function WeekChart({ days, today }: { days: DashboardAnalytics['week']['days']; today: string }) {
  const max = Math.max(60, ...days.map((d) => d.minutes));
  return (
    <ol className="flex gap-2" aria-label="Study time this week">
      {days.map((day) => {
        const label = `${formatDate(day.date, { weekday: 'long' })}: ${formatHours(day.minutes)} studied`;
        return (
          <li key={day.date} title={label} aria-label={label} className="flex-1 flex flex-col items-center">
            <span className="h-4 text-[11px] text-on-surface-variant">{day.minutes > 0 && formatHours(day.minutes)}</span>
            <span className="w-full flex items-end justify-center border-b border-outline" style={{ height: BAR_AREA_PX }}>
              <span
                className="w-5 bg-primary"
                style={{ height: Math.round((day.minutes / max) * BAR_AREA_PX), borderRadius: '4px 4px 0 0' }}
              />
            </span>
            <span className={`text-xs mt-1 ${day.date === today ? 'font-bold text-on-surface' : 'text-on-surface-variant'}`}>
              {formatDate(day.date, { weekday: 'short' })}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Score({ value }: { value: number | null }) {
  if (value === null) return <span className="text-on-surface-variant">–</span>;
  return (
    <span className="flex items-center gap-2">
      <span className="w-10 shrink-0 tabular-nums">{value}%</span>
      <span className="flex-1 h-2 rounded-r bg-surface-container" aria-hidden="true">
        <span className="block h-full rounded-r bg-primary" style={{ width: `${Math.min(value, 100)}%` }} />
      </span>
    </span>
  );
}

/** Quiz and exam averages side by side, weakest subject first. */
export function PerformanceTable({ subjects }: { subjects: Performance[] }) {
  return (
    <table className="w-full table-fixed text-sm text-on-surface">
      <thead>
        <tr className="text-left text-xs text-on-surface-variant">
          <th scope="col" className="w-2/5 pb-2 font-medium">Subject</th>
          <th scope="col" className="pb-2 pr-4 font-medium">Quizzes</th>
          <th scope="col" className="pb-2 font-medium">Exams</th>
        </tr>
      </thead>
      <tbody>
        {subjects.map((s) => (
          <tr key={s.subject}>
            <th scope="row" className="py-2 pr-4 text-left font-medium break-words">{s.subject}</th>
            <td className="py-2 pr-4"><Score value={s.quizAverage} /></td>
            <td className="py-2"><Score value={s.examAverage} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
