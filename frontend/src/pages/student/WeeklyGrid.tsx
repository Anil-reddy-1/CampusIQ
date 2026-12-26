import { useState } from 'react';
import type { TimetableRecord } from '../../types';
import { layoutWeek, type Block, type Week } from './weekLayout';

interface WeeklyGridProps {
  classes: TimetableRecord[];
  onSelect: (record: TimetableRecord) => void;
}

/** A week of classes: a grid on wide screens, one day at a time on phones. */
export function WeeklyGrid({ classes, onSelect }: WeeklyGridProps) {
  const week = layoutWeek(classes);
  return (
    <>
      <div className="hidden md:block overflow-x-auto custom-scrollbar">
        <WeekTable week={week} onSelect={onSelect} />
      </div>
      <div className="md:hidden">
        <DayView week={week} onSelect={onSelect} />
      </div>
    </>
  );
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const DAY_REM = 3.5;
const BREAK_REM = 2;

function WeekTable({ week: { columns, days }, onSelect }: { week: Week; onSelect: WeeklyGridProps['onSelect'] }) {
  // Short slices appear only when classes start or end at irregular times.
  const widths = columns.map((c) => (c.isBreak ? BREAK_REM : minutes(c.end) - minutes(c.start) < 30 ? 4 : 7));
  const minWidth = widths.reduce((sum, width) => sum + width, DAY_REM);

  return (
    <table className="w-full table-fixed border-separate" style={{ minWidth: `${minWidth}rem`, borderSpacing: 4 }}>
      <colgroup>
        <col style={{ width: `${DAY_REM}rem` }} />
        {columns.map((c, i) => (
          <col key={c.start} style={c.isBreak ? { width: `${BREAK_REM}rem` } : { width: `${(widths[i] / minWidth) * 100}%` }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">Day</span>
          </th>
          {columns.map((c) => (
            <th key={c.start} scope="col" className="pb-1 text-xs font-medium text-on-surface-variant align-bottom">
              {c.isBreak ? <span className="sr-only">{`Break ${c.start} to ${c.end}`}</span> : `${c.start}–${c.end}`}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {days.map(({ day, blocks }, row) => (
          <tr key={day}>
            <th scope="row" className="text-left text-sm font-semibold text-on-surface">
              <abbr title={day} className="no-underline">
                {day.slice(0, 3)}
              </abbr>
            </th>
            {columns.map((c, i) => {
              if (c.isBreak) {
                return row === 0 ? (
                  <td
                    key={c.start}
                    rowSpan={days.length}
                    title={`${c.start}–${c.end}`}
                    className="rounded-lg bg-surface-container text-center align-middle text-xs text-on-surface-variant"
                  >
                    <span style={{ writingMode: 'vertical-rl' }}>Break</span>
                  </td>
                ) : null;
              }
              const block = blocks.find((b) => b.from <= i && i < b.to);
              if (!block) return <td key={c.start} className="h-16 rounded-lg bg-surface-container-low" />;
              if (block.from !== i) return null;
              return (
                <td key={c.start} colSpan={block.to - block.from} className="h-16 p-0 align-top">
                  <BlockClasses block={block} onSelect={onSelect} />
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BlockClasses({ block, onSelect }: { block: Block; onSelect: WeeklyGridProps['onSelect'] }) {
  return (
    <div className="flex flex-col gap-1 h-full">
      {block.classes.map((c) => (
        <ClassButton key={c.id} record={c} showTime={block.classes.length > 1} onSelect={onSelect} />
      ))}
    </div>
  );
}

function DayView({ week: { days }, onSelect }: { week: Week; onSelect: WeeklyGridProps['onSelect'] }) {
  const [picked, setPicked] = useState(() => new Date().toLocaleDateString('en-US', { weekday: 'long' }));
  // Sunday, and a day that disappears after its last class is deleted, may not be listed.
  const current = days.find(({ day }) => day === picked) ?? days[0];
  const classes = current.blocks.flatMap((b) => b.classes);

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Day" className="flex gap-1">
        {days.map(({ day }) => (
          <button
            key={day}
            type="button"
            aria-label={day}
            aria-pressed={day === current.day}
            onClick={() => setPicked(day)}
            className={`flex-1 py-2 rounded-lg text-xs font-medium focus-ring ${
              day === current.day ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'
            }`}
          >
            {day.slice(0, 3)}
          </button>
        ))}
      </div>
      {classes.length === 0 ? (
        <p className="py-4 text-sm text-center text-on-surface-variant">No classes on {current.day}.</p>
      ) : (
        <ul className="space-y-2">
          {classes.map((c) => (
            <li key={c.id}>
              <ClassButton record={c} showTime onSelect={onSelect} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface ClassButtonProps {
  record: TimetableRecord;
  showTime: boolean;
  onSelect: WeeklyGridProps['onSelect'];
}

function ClassButton({ record, showTime, onSelect }: ClassButtonProps) {
  const time = `${record.startTime}–${record.endTime}`;
  const details = [record.teacher, record.location].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={() => onSelect(record)}
      aria-label={`Edit ${record.subjectName}, ${record.dayOfWeek} ${time}${details && `, ${details}`}`}
      className="flex-1 w-full p-2 rounded-lg bg-primary-light text-left focus-ring hover:ring-2 hover:ring-primary/40"
    >
      <span className="block text-sm font-semibold text-on-surface break-words">{record.subjectName}</span>
      {showTime && <span className="block text-xs text-on-surface-variant">{time}</span>}
      {details && <span className="block text-xs text-on-surface-variant break-words">{details}</span>}
    </button>
  );
}
