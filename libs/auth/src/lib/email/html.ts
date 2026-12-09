/** Escape text interpolated into email HTML (names, schools and channels are user-entered). */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Markup that is safe to embed as is, with the plain text it reads as. Only the `h` tag and `bold`
 * make one, so nothing reaches an email without going through `escapeHtml`.
 */
export class Html {
  constructor(
    readonly html: string,
    readonly text: string,
  ) {}
}

/** A piece of copy: a plain string (escaped when rendered) or markup built with `h` / `bold`. */
export type Copy = string | Html;

export const copyHtml = (c: Copy): string => (typeof c === 'string' ? escapeHtml(c) : c.html);
export const copyText = (c: Copy): string => (typeof c === 'string' ? c : c.text);

const stripTags = (s: string) => s.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '');

/**
 * Tagged template for copy with markup: the literal parts are trusted (`<strong>`, `<br>`), every
 * interpolated value is HTML-escaped unless it is already `Html`.
 */
export function h(strings: TemplateStringsArray, ...values: Copy[]): Html {
  let html = '';
  let text = '';
  strings.forEach((literal, i) => {
    html += literal;
    text += stripTags(literal);
    if (i < values.length) {
      html += copyHtml(values[i]);
      text += copyText(values[i]);
    }
  });
  return new Html(html, text);
}

/** Emphasised text, e.g. the school name inside a sentence. */
export function bold(value: string): Html {
  return new Html(`<strong class="strong" style="color:#0B1530;font-weight:600;">${escapeHtml(value)}</strong>`, value);
}

/** First word of a full name, for greetings. */
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}
