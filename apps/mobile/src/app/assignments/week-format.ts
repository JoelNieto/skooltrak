/** MOB-003-S09: how Tareas words and groups a week. Days are `YYYY-MM-DD`. Pure, for tests. */

const SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const at = (day: string) => new Date(`${day}T00:00:00Z`);

export function addDays(day: string, days: number): string {
  const d = at(day);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface WeekDay {
  day: string;
  /** "Lun" */
  short: string;
  /** 16 */
  date: number;
  /** "lunes 16 de noviembre" */
  long: string;
}

/** The seven days of the week that starts on `monday`. */
export function weekDays(monday: string): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    const d = at(day);
    return {
      day,
      short: SHORT[d.getUTCDay()],
      date: d.getUTCDate(),
      long: `${LONG[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`,
    };
  });
}

/** "16 – 22 de noviembre", or "30 de noviembre – 6 de diciembre" across months. */
export function weekRangeText(monday: string): string {
  const start = at(monday);
  const end = at(addDays(monday, 6));
  const endText = `${end.getUTCDate()} de ${MONTHS[end.getUTCMonth()]}`;
  return start.getUTCMonth() === end.getUTCMonth()
    ? `${start.getUTCDate()} – ${endText}`
    : `${start.getUTCDate()} de ${MONTHS[start.getUTCMonth()]} – ${endText}`;
}

/** "Hoy · lunes 16", else "Miércoles 18". */
export function dayHeading(day: string, today: string): string {
  const d = at(day);
  const text = `${LONG[d.getUTCDay()]} ${d.getUTCDate()}`;
  return day === today ? `Hoy · ${text}` : text.charAt(0).toUpperCase() + text.slice(1);
}

/** The phone's calendar day of an instant (the school's, for a family in the school's town). */
export function localDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Items grouped by their day, in day order; days without items are left out. */
export function byDay<T extends { dueAt: string }>(items: T[]): { day: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const day = localDay(item.dueAt);
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, list]) => ({ day, items: list }));
}

/** The Monday of a day's week. */
export function mondayOf(day: string): string {
  return addDays(day, -((at(day).getUTCDay() + 6) % 7));
}
