import type { TimetableRecord } from '../../types';
import { DAYS } from './extractionFields';

/** Classes shown together: usually one, more when they overlap. Columns are [from, to). */
export interface Block {
  from: number;
  to: number;
  classes: TimetableRecord[];
}

export interface Week {
  /** The time between two neighbouring start or end times. In a break, no day has a class. */
  columns: { start: string; end: string; isBreak: boolean }[];
  days: { day: string; blocks: Block[] }[];
}

/** Arrange classes for a grid with days down the side and times across the top. */
export function layoutWeek(classes: TimetableRecord[]): Week {
  const times = [...new Set(classes.flatMap((c) => [c.startTime, c.endTime]))].sort();

  const days = DAYS.map((day) => {
    const blocks: Block[] = [];
    const own = classes
      .filter((c) => c.dayOfWeek.toLowerCase() === day.toLowerCase())
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (const c of own) {
      const from = times.indexOf(c.startTime);
      const to = times.indexOf(c.endTime);
      const last = blocks.at(-1);
      if (last && from < last.to) {
        last.to = Math.max(last.to, to);
        last.classes.push(c);
      } else {
        blocks.push({ from, to, classes: [c] });
      }
    }
    return { day, blocks };
  }).filter(({ day, blocks }) => day !== 'Sunday' || blocks.length > 0);

  const columns = times.slice(0, -1).map((start, i) => ({
    start,
    end: times[i + 1],
    isBreak: !days.some(({ blocks }) => blocks.some((b) => b.from <= i && i < b.to)),
  }));
  return { columns, days };
}
