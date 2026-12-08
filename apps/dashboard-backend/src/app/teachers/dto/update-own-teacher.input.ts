/**
 * `PATCH /teachers/me` (PPL-003-S04, BR .2): only what is sent changes. These are the only keys accepted; any other
 * key, even with its current value, gets `403 Este dato lo cambia Administración.`
 */
export class UpdateOwnTeacherInput {
  /** `Prof.`, `Lic.`, `Mgtr.`, `Dr.` or `Dra.`; empty or `null` clears it. */
  title?: string | null;
  /** At most 280 characters (BR .1), `400` beyond. */
  bio?: string | null;
  /** *Enseña desde*: a four-digit year, not in the future; `null` clears it. */
  teacherSince?: number | null;
  /** The horario de atención (COM-004): at most 120 characters, `400` beyond. */
  officeHours?: string | null;
  /** Whether parents may start a conversation (COM-004). */
  acceptsParentMessages?: boolean;
}
