/**
 * Text with format (ACA-004 BR .20). `cleanRichText` reads the HTML and writes it again from an
 * allow-list: the output holds only the literal tags below, with escaped text and attribute values.
 * The list is what the editor (`ui-text-editor`) produces.
 */

/** Allowed elements. Those in `VOID` have no content. */
const ALLOWED = new Set(
  (
    'p h1 h2 h3 h4 h5 h6 strong em u s code pre blockquote ul ol li br hr mark a ' +
    'table colgroup col tbody thead tr th td'
  ).split(' '),
);
const VOID = new Set(['br', 'hr', 'col']);

/** Elements dropped with their content, whose content is read as plain text up to their end tag. */
const DROPPED_TEXT = new Set(['script', 'style', 'iframe', 'noscript', 'textarea', 'title', 'xmp']);
/** Elements dropped with their content, which can hold other elements. */
const DROPPED_TREE = new Set(['object', 'svg', 'math', 'template']);

const ALIGNABLE = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'th', 'td']);
const ALIGNMENTS = new Set(['left', 'center', 'right', 'justify']);
/** Starting one of these ends an open paragraph or heading. */
const BLOCKS = new Set('p h1 h2 h3 h4 h5 h6 ul ol li pre blockquote hr table tr td th tbody thead colgroup'.split(' '));
const PARAGRAPHS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
/** Deeper elements are left out and their text kept. */
const MAX_DEPTH = 100;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü',
  iquest: '¿', iexcl: '¡', copy: '©', reg: '®', deg: '°', times: '×', divide: '÷', plusmn: '±',
  hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”',
  lsquo: '‘', rsquo: '’', euro: '€', frac12: '½', frac14: '¼', frac34: '¾',
};

/** Character references, read once. A reference this doesn't know stays as written. */
function decodeEntities(text: string): string {
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*)(;?)/g, (whole, name: string, semi: string) => {
    if (name[0] === '#') {
      const hex = name[1] === 'x' || name[1] === 'X';
      const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '\ufffd';
    }
    return semi && Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : whole;
  });
}

/** Control characters other than tab and line breaks. */
// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0000-\u0008\u000b\u000e-\u001f\u007f-\u009f]/g;
/** Something a reader sees: not a space of any kind, nor a zero-width character. */
const VISIBLE = /[^\s\u00ad\u200b-\u200f\u2060\ufeff]/;

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
const escapeAttribute = (value: string) => escapeText(value).replace(/"/g, '&quot;');

type Attributes = Map<string, string>;
type Token =
  | { type: 'text'; text: string }
  | { type: 'start'; name: string; attributes: Attributes; selfClosing: boolean }
  | { type: 'end'; name: string };

const isSpace = (char: string) => char === ' ' || char === '\n' || char === '\t' || char === '\r' || char === '\f';
const isLetter = (char: string | undefined) => !!char && /[a-zA-Z]/.test(char);

/** Reads a tag from the character after `<` or `</`. Returns null when the input ends inside it. */
function readTag(html: string, from: number) {
  const length = html.length;
  let i = from;
  const until = (stop: (char: string) => boolean) => {
    const start = i;
    while (i < length && !stop(html[i])) i++;
    return html.slice(start, i);
  };
  const skip = (match: (char: string) => boolean) => {
    while (i < length && match(html[i])) i++;
  };

  const name = until((c) => isSpace(c) || c === '/' || c === '>').toLowerCase();
  const attributes: Attributes = new Map();
  let selfClosing = false;
  for (;;) {
    skip(isSpace);
    if (i >= length) return null;
    if (html[i] === '>') return { name, attributes, selfClosing, end: i + 1 };
    if (html[i] === '/') {
      i++;
      selfClosing = html[i] === '>';
      continue;
    }
    // The first character belongs to the name even when it is `=`.
    const first = html[i++];
    const attribute = (first + until((c) => isSpace(c) || c === '/' || c === '>' || c === '=')).toLowerCase();
    skip(isSpace);
    let value = '';
    if (html[i] === '=') {
      i++;
      skip(isSpace);
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close < 0) return null;
        value = html.slice(i + 1, close);
        i = close + 1;
      } else {
        value = until((c) => isSpace(c) || c === '>');
      }
    }
    if (!attributes.has(attribute)) attributes.set(attribute, value);
  }
}

/** The position after a comment that starts at `from` (`<!--`); the end of the input when unclosed. */
function afterComment(html: string, from: number): number {
  const close = /-->|--!>/g;
  close.lastIndex = from + 2; // `<!-->` is a whole comment.
  return close.exec(html) ? close.lastIndex : html.length;
}

/** The tags and texts of the input, in order. Comments and declarations are left out. */
function* tokenize(html: string): Generator<Token> {
  const length = html.length;
  let i = 0;
  let textStart = 0;
  while (i < length) {
    const open = html.indexOf('<', i);
    if (open < 0) break;
    const next = html[open + 1];
    const closing = next === '/';
    const isTag = isLetter(next) || (closing && isLetter(html[open + 2]));
    const isOther = next === '!' || next === '?' || (closing && open + 2 < length);
    if (!isTag && !isOther) {
      i = open + 1;
      continue;
    }
    if (open > textStart) yield { type: 'text', text: html.slice(textStart, open) };

    if (!isTag) {
      if (html.startsWith('<!--', open)) {
        i = afterComment(html, open);
      } else {
        const close = html.indexOf('>', open + 2);
        i = close < 0 ? length : close + 1;
      }
    } else {
      const tag = readTag(html, open + (closing ? 2 : 1));
      i = tag ? tag.end : length;
      if (tag && closing) {
        yield { type: 'end', name: tag.name };
      } else if (tag) {
        yield { type: 'start', name: tag.name, attributes: tag.attributes, selfClosing: tag.selfClosing };
        if (DROPPED_TEXT.has(tag.name)) {
          const end = new RegExp(`</${tag.name}(?=[\\s/>])`, 'gi');
          end.lastIndex = i;
          const found = end.exec(html);
          i = found ? found.index : length;
        }
      }
    }
    textStart = i;
  }
  if (textStart < length) yield { type: 'text', text: html.slice(textStart) };
}

/** An http, https or mailto address, or null. */
function safeHref(raw: string): string | null {
  const href = decodeEntities(raw)
    .replace(CONTROLS, '')
    .replace(/[\t\r\n\f]/g, '')
    .trim()
    .replace(/\s/g, '%20');
  return /^(https?|mailto):/i.test(href) ? href : null;
}

function alignment(style: string): string | null {
  let found: string | null = null;
  for (const declaration of decodeEntities(style).split(';')) {
    const colon = declaration.indexOf(':');
    if (declaration.slice(0, colon).trim().toLowerCase() !== 'text-align') continue;
    const value = declaration.slice(colon + 1).trim().toLowerCase();
    if (ALIGNMENTS.has(value)) found = value;
  }
  return found;
}

/** The start tag as written out, or null to leave the element out and keep its text. */
function startTag(name: string, attributes: Attributes): string | null {
  const kept: string[] = [];
  const keep = (attribute: string, pattern: RegExp) => {
    const value = attributes.has(attribute) ? decodeEntities(attributes.get(attribute) as string).trim() : '';
    if (pattern.test(value)) kept.push(`${attribute}="${value}"`);
  };

  if (name === 'a') {
    const href = safeHref(attributes.get('href') ?? '');
    if (href === null) return null;
    kept.push('target="_blank"', 'rel="noopener noreferrer nofollow"', `href="${escapeAttribute(href)}"`);
  }
  if (name === 'ol') keep('start', /^-?\d{1,9}$/);
  if (name === 'td' || name === 'th') {
    keep('colspan', /^[1-9]\d{0,2}$/);
    keep('rowspan', /^[1-9]\d{0,2}$/);
    keep('colwidth', /^\d{1,5}(,\d{1,5}){0,99}$/);
  }
  if (ALIGNABLE.has(name)) {
    const align = alignment(attributes.get('style') ?? '');
    if (align) kept.push(`style="text-align: ${align};"`);
  }
  return `<${[name, ...kept].join(' ')}>`;
}

/** The position in `stack` of the innermost element of `names`, looking no further out than `limits`; -1 if none. */
function openElement(stack: string[], names: Set<string> | string[], limits: string[] = []): number {
  const wanted = new Set(names);
  for (let i = stack.length - 1; i >= 0; i--) {
    if (wanted.has(stack[i])) return i;
    if (limits.includes(stack[i])) break;
  }
  return -1;
}

/** The elements that a new one ends by itself, as a browser does. */
function implicitlyEnded(stack: string[], name: string): number[] {
  const ended: number[] = [];
  if (BLOCKS.has(name)) ended.push(openElement(stack, PARAGRAPHS));
  if (name === 'li') ended.push(openElement(stack, ['li'], ['ul', 'ol', 'td', 'th']));
  if (name === 'tr') ended.push(openElement(stack, ['tr'], ['table', 'tbody', 'thead']));
  if (name === 'td' || name === 'th') ended.push(openElement(stack, ['td', 'th'], ['tr', 'table']));
  if (name === 'tbody' || name === 'thead') ended.push(openElement(stack, ['tbody', 'thead'], ['table']));
  if (name === 'a') ended.push(openElement(stack, ['a'], ['table', 'td', 'th']));
  return ended.filter((index) => index >= 0);
}

/**
 * The same text with only the allowed formats, well nested. '' when there is nothing to read.
 * Linear in the input, and `clean(clean(x)) === clean(x)`.
 */
export function cleanRichText(html: string | null | undefined): string {
  if (typeof html !== 'string' || !html) return '';
  const out: string[] = [];
  const stack: string[] = [];
  let dropped: { name: string; depth: number } | null = null;
  let visible = false;

  const closeFrom = (index: number) => {
    while (stack.length > index) out.push(`</${stack.pop()}>`);
  };

  for (const token of tokenize(html)) {
    if (dropped) {
      if (token.type === 'start' && token.name === dropped.name && !token.selfClosing) dropped.depth++;
      if (token.type === 'end' && token.name === dropped.name && --dropped.depth === 0) dropped = null;
      continue;
    }
    if (token.type === 'text') {
      const text = decodeEntities(token.text).replace(CONTROLS, '');
      visible ||= VISIBLE.test(text);
      out.push(escapeText(text));
    } else if (token.type === 'start') {
      const { name } = token;
      if (DROPPED_TEXT.has(name) || DROPPED_TREE.has(name)) {
        // `<svg/>` and `<math/>` have no content.
        if (!(token.selfClosing && (name === 'svg' || name === 'math'))) dropped = { name, depth: 1 };
        continue;
      }
      if (!ALLOWED.has(name)) continue;
      const tag = startTag(name, token.attributes);
      if (tag === null) continue;
      for (const index of implicitlyEnded(stack, name)) if (index < stack.length) closeFrom(index);
      if (!VOID.has(name)) {
        if (stack.length >= MAX_DEPTH) continue;
        stack.push(name);
      }
      out.push(tag);
    } else {
      const names = PARAGRAPHS.has(token.name) && token.name !== 'p' ? ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] : [token.name];
      const index = openElement(stack, names);
      if (index >= 0) closeFrom(index);
    }
  }
  closeFrom(0);
  return visible ? out.join('') : '';
}

/** Whether a text with format has anything to read (an empty editor gives `<p></p>`). */
export function hasRichText(html: string | null | undefined): boolean {
  return cleanRichText(html) !== '';
}
