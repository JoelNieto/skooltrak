/** Where a schedule slot (`HH:mm` strings, school-local) stands at `now`. */
export type TimeState = 'LATER' | 'NOW' | 'PAST';

export function timeState(slot: { startTime: string; endTime: string }, now: string): TimeState {
  if (slot.startTime > now) return 'LATER';
  return slot.endTime > now ? 'NOW' : 'PAST';
}

/** A timetable block (BR-HOM-001.21): the rows that start together, as one stretch of the school day. */
export interface ScheduleBlock<R extends { startTime: string; endTime: string; recess: boolean }> {
  start: string;
  end: string;
  recess: boolean;
  /** "Bloque N" for classes (numbered in time order), "Recreo" for breaks. */
  label: string;
  rows: R[];
}

/**
 * BR-HOM-001.21: rows with the same start time and the same kind form one block; it spans the
 * earliest start to the latest end. Blocks come in time order (a class before a break at the same start).
 */
export function scheduleBlocks<R extends { startTime: string; endTime: string; recess: boolean }>(
  rows: R[],
): ScheduleBlock<R>[] {
  const groups = new Map<string, R[]>();
  for (const row of rows) {
    const key = `${row.recess ? 'break' : 'class'}|${row.startTime}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  let number = 0;
  return [...groups.values()]
    .sort((a, b) => a[0].startTime.localeCompare(b[0].startTime) || Number(a[0].recess) - Number(b[0].recess))
    .map((group) => {
      const recess = group[0].recess;
      return {
        start: group[0].startTime,
        end: group.map((s) => s.endTime).sort()[group.length - 1],
        recess,
        label: recess ? 'Recreo' : `Bloque ${++number}`,
        rows: group,
      };
    });
}
