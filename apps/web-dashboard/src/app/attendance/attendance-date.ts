/**
 * "viernes, 4 de diciembre de 2026". An attendance `date` is a calendar day (`@db.Date`, sent as
 * midnight UTC), so it is formatted in UTC: local time would show the day before west of Greenwich.
 */
export function attendanceDateText(iso: string): string {
  return new Intl.DateTimeFormat('es', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(iso));
}
