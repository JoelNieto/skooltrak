/**
 * ACA-003 BR .8: what counts as an assignment key in message text. Shared by the API (which stores the
 * mentions when a message is sent) and the web (which splits the body at the mentioned keys), so both
 * always agree on where a key starts and ends.
 */

/** BR .8: at most this many distinct keys become mentions per message. */
export const MAX_MENTIONS = 20;

export interface KeyMatch {
  /** Upper case, without the `#`. */
  key: string;
  /** Offsets into the text; the match includes a leading `#` when there is one. */
  start: number;
  end: number;
}

/** Case-insensitive `PREFIX-n`, an optional `#` before it, never glued to another letter or digit. */
const KEY_IN_TEXT = /(?<![\p{L}\p{N}])#?([A-Za-z0-9]+-\d+)(?![\p{L}\p{N}])/gu;
/** Text inside a link isn't a key: `https://x.test/MAT7-12`. */
const URL_IN_TEXT = /(?:https?:\/\/|www\.)\S+/gi;

/** Every key in the text, in order, skipping the ones inside a URL. Repeats are kept: they are located, not counted. */
export function findKeyMatches(text: string): KeyMatch[] {
  const urls = [...text.matchAll(URL_IN_TEXT)].map((m) => [m.index, m.index + m[0].length] as const);
  const inUrl = (start: number, end: number) => urls.some(([from, to]) => start < to && end > from);
  const matches: KeyMatch[] = [];
  for (const m of text.matchAll(KEY_IN_TEXT)) {
    const start = m.index;
    const end = start + m[0].length;
    if (!inUrl(start, end)) matches.push({ key: m[1].toUpperCase(), start, end });
  }
  return matches;
}

/** BR .8: the distinct keys of a message, upper case, in order of appearance, at most `MAX_MENTIONS`. */
export function extractKeys(text: string): string[] {
  return [...new Set(findKeyMatches(text).map((m) => m.key))].slice(0, MAX_MENTIONS);
}

export type MessageTextPart = { text: string } | { text: string; key: string };

/**
 * Splits a body into plain text and the keys in `keys` (upper case), so the client can draw those as
 * chips. Everything else, including keys not in `keys`, stays in the text parts; joining the parts'
 * `text` gives the body back exactly.
 */
export function splitAtKeys(text: string, keys: ReadonlySet<string>): MessageTextPart[] {
  const parts: MessageTextPart[] = [];
  let cursor = 0;
  for (const m of findKeyMatches(text)) {
    if (!keys.has(m.key)) continue;
    if (m.start > cursor) parts.push({ text: text.slice(cursor, m.start) });
    parts.push({ text: text.slice(m.start, m.end), key: m.key });
    cursor = m.end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}

/** ACA-003 FR .8: one row of `GET /v1/assignments/mentionable`, the `#` list of a composer. */
export interface MentionableAssignment {
  id: string;
  /** `MAT7-12`: what is inserted into the text. */
  key: string;
  title: string;
  courseId: string;
  courseName: string;
  /** ISO date: the latest the caller sees (their groups' dates; staff: the assignment's own). */
  dueDate: string;
}

/** What narrows and ranks the `#` list; it never widens what the caller may see (BR .11). */
export interface MentionContext {
  courseId?: string | null;
  studentId?: string | null;
  schoolId?: string | null;
}
