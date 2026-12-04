/** MOB-003-S08: how the assignment page words dates. Pure, for tests. */

const DAY = 86_400_000;
const longDay = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

/** "Miércoles 25 de noviembre". */
export function dueDayText(iso: string): string {
  const text = longDay.format(new Date(iso)).replace(',', '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "12 nov". */
export function shortDayText(iso: string): string {
  return shortDay.format(new Date(iso)).replace('.', '');
}

/** By calendar days on the phone: "vence hoy", "vence mañana", "faltan 3 días", "venció ayer", "venció hace 4 días". */
export function dueRelative(iso: string, now: Date): string {
  const at = new Date(iso);
  const days = Math.round((midnight(at) - midnight(now)) / DAY);
  if (days === 0) return 'vence hoy';
  if (days === 1) return 'vence mañana';
  if (days > 1) return `faltan ${days} días`;
  if (days === -1) return 'venció ayer';
  return `venció hace ${-days} días`;
}

function midnight(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
