/**
 * COM-005 BR .1 and .2: the small set of formats a message body can carry, written as text.
 *
 * `parseMessage` turns a body into blocks and inlines that a client draws as nodes (never as an HTML
 * string); `plainText` removes the markers for previews and notifications. Nothing here produces
 * markup, and nothing else is read: no headings, quotes, code, tables, images or HTML.
 *
 *   `**bold**`, `*italic*`, `_italic_`   only when paired within one line and touching the text inside
 *   `- item` / `* item`                  consecutive lines form a bulleted list; `1. item` a numbered one
 *   `[text](url)` and bare URLs          links, only for https:, http: and mailto:
 *   `\*`                                 a backslash before a marker shows it literally
 *
 * Every pass is linear in the length of the body (no backtracking regular expressions over the text).
 */

export type MessageInline =
  | { kind: 'text'; text: string; bold?: true; italic?: true }
  | { kind: 'link'; text: string; href: string; bold?: true; italic?: true }
  | { kind: 'break' };

export type MessageBlock =
  | { kind: 'paragraph'; inlines: MessageInline[] }
  | { kind: 'list'; ordered: boolean; start: number; items: MessageInline[][] };

/** Characters a backslash can hide. Before any other character a backslash is just a backslash. */
const ESCAPABLE = '\\*_[]()-';
/** Trailing punctuation that belongs to the sentence, not to a bare URL. */
const URL_TRAILING = '.,;:!?*_\'"]';

/** Bare links, so `plainText` can give them back as typed (their display text drops the scheme). */
const bareLinks = new WeakSet<object>();

const isSpace = (c: string | undefined) => {
  if (c === undefined) return false;
  const code = c.charCodeAt(0);
  return code < 128 ? code === 32 || (code >= 9 && code <= 13) : /\s/.test(c);
};
const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** BR .1: only https, http and mailto, with something after the scheme. */
export function isSafeUrl(url: string): boolean {
  if (!/^(?:https?:\/\/[^\s/?#]|mailto:[^\s])/i.test(url) || /\s/.test(url)) return false;
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    if (code < 32 || code === 127) return false;
  }
  return true;
}

/** How a bare link is shown: without its scheme (`mailto:` and `https://`). */
export function linkDisplayText(href: string): string {
  if (/^mailto:/i.test(href)) return href.slice('mailto:'.length).split('?')[0];
  return href.replace(/^https?:\/\//i, '');
}

type Node =
  | { t: 'text'; text: string }
  | { t: 'link'; text: string; href: string; bare: boolean }
  | {
      t: 'delim';
      ch: string;
      n: number;
      canOpen: boolean;
      canClose: boolean;
      /** Characters not yet used by a pair, while pairing. */
      left: number;
      openB: number;
      openI: number;
      closeB: number;
      closeI: number;
    };

/** `[text](url)` starting at `i`, or null. The text has no nested `[`; the url may hold balanced parentheses. */
function markdownLink(line: string, i: number): { text: string; href: string; end: number } | null {
  let j = i + 1;
  while (j < line.length && line[j] !== ']') {
    if (line[j] === '[') return null;
    j += line[j] === '\\' ? 2 : 1;
  }
  if (j >= line.length || line[j + 1] !== '(') return null;
  let k = j + 2;
  let depth = 0;
  while (k < line.length) {
    const c = line[k];
    if (isSpace(c) || c === '[') return null;
    if (c === '(') depth++;
    else if (c === ')') {
      if (depth === 0) break;
      depth--;
    }
    k++;
  }
  if (k >= line.length) return null;
  const href = line.slice(j + 2, k);
  const text = line.slice(i + 1, j).replace(/\\([\\*_[\]()-])/g, '$1');
  if (!text || !isSafeUrl(href)) return null;
  return { text, href, end: k + 1 };
}

/** A bare URL starting at `i`, trailing sentence punctuation left out, or null. */
function bareUrl(line: string, i: number): { href: string; end: number } | null {
  if (isWord(line[i - 1])) return null;
  const head = line.slice(i, i + 8).toLowerCase();
  if (!head.startsWith('http://') && !head.startsWith('https://') && !head.startsWith('mailto:')) return null;
  let end = i;
  while (end < line.length && !isSpace(line[end]) && !'<>"'.includes(line[end])) end++;
  let opens = 0;
  let closes = 0;
  for (let p = i; p < end; p++) {
    if (line[p] === '(') opens++;
    else if (line[p] === ')') closes++;
  }
  while (end > i) {
    const last = line[end - 1];
    if (URL_TRAILING.includes(last)) end--;
    else if (last === ')' && closes > opens) {
      closes--;
      end--;
    } else break;
  }
  const href = line.slice(i, end);
  return isSafeUrl(href) ? { href, end } : null;
}

/** One line of text as inlines: formats, links and escapes. Marker pairing never crosses lines. */
function parseLine(line: string): MessageInline[] {
  const nodes: Node[] = [];
  let buf = '';
  const flush = () => {
    if (buf) nodes.push({ t: 'text', text: buf });
    buf = '';
  };

  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === '\\') {
      const next = line[i + 1];
      if (next !== undefined && ESCAPABLE.includes(next)) {
        buf += next;
        i += 2;
      } else if (i === 0 && /^\\\d{1,9}\./.test(line)) {
        i += 1; // `\1.` at the start of a line: not a list
      } else {
        buf += c;
        i += 1;
      }
    } else if (c === '[') {
      const link = markdownLink(line, i);
      if (link) {
        flush();
        nodes.push({ t: 'link', text: link.text, href: link.href, bare: false });
        i = link.end;
      } else {
        buf += c;
        i += 1;
      }
    } else if (c === '*' || c === '_') {
      let j = i;
      while (line[j] === c) j++;
      const n = j - i;
      const prev = line[i - 1];
      const next = line[j];
      // `*` runs of 1-3 (italic, bold, both); `_` only alone, so `__init__` stays as typed.
      const sized = c === '*' ? n <= 3 : n === 1;
      const canOpen = sized && next !== undefined && !isSpace(next) && (c === '*' || !isWord(prev));
      const canClose = sized && prev !== undefined && !isSpace(prev) && (c === '*' || !isWord(next));
      if (canOpen || canClose) {
        flush();
        nodes.push({ t: 'delim', ch: c, n, canOpen, canClose, left: n, openB: 0, openI: 0, closeB: 0, closeI: 0 });
      } else {
        buf += line.slice(i, j);
      }
      i = j;
    } else if ((c === 'h' || c === 'H' || c === 'm' || c === 'M') && bareUrl(line, i)) {
      const url = bareUrl(line, i) as { href: string; end: number };
      flush();
      nodes.push({ t: 'link', text: linkDisplayText(url.href), href: url.href, bare: true });
      i = url.end;
    } else {
      buf += c;
      i += 1;
    }
  }
  flush();

  // Pair markers: a closer takes the nearest opener of its kind; openers it jumps over stay literal.
  const stack: Extract<Node, { t: 'delim' }>[] = [];
  for (const node of nodes) {
    if (node.t !== 'delim') continue;
    if (node.canClose) {
      while (node.left > 0) {
        let k = stack.length - 1;
        while (k >= 0 && stack[k].ch !== node.ch) k--;
        if (k < 0) break;
        const opener = stack[k];
        const use = node.ch === '*' && node.left >= 2 && opener.left >= 2 ? 2 : 1;
        if (use === 2) {
          opener.openB++;
          node.closeB++;
        } else {
          opener.openI++;
          node.closeI++;
        }
        opener.left -= use;
        node.left -= use;
        stack.length = k + 1;
        if (opener.left === 0) stack.pop();
      }
    }
    if (node.left > 0 && node.canOpen) stack.push(node);
  }

  const out: MessageInline[] = [];
  let bold = 0;
  let italic = 0;
  const push = (text: string, href?: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (!href && last?.kind === 'text' && !!last.bold === bold > 0 && !!last.italic === italic > 0) {
      last.text += text;
      return;
    }
    const inline: Exclude<MessageInline, { kind: 'break' }> = href === undefined ? { kind: 'text', text } : { kind: 'link', text, href };
    if (bold > 0) inline.bold = true;
    if (italic > 0) inline.italic = true;
    out.push(inline);
  };
  for (const node of nodes) {
    if (node.t === 'text') push(node.text);
    else if (node.t === 'link') {
      push(node.text, node.href);
      if (node.bare) bareLinks.add(out[out.length - 1]);
    } else {
      bold -= node.closeB;
      italic -= node.closeI;
      push(node.ch.repeat(node.n - 2 * (node.closeB + node.openB) - node.closeI - node.openI));
      bold += node.openB;
      italic += node.openI;
    }
  }
  return out;
}

/** A list item line: `- x`, `* x` or `12. x`. */
function listItem(line: string): { ordered: boolean; start: number; text: string } | null {
  if ((line[0] === '-' || line[0] === '*') && line[1] === ' ') {
    const text = line.slice(2).trimStart();
    return text ? { ordered: false, start: 1, text } : null;
  }
  const m = /^(\d{1,9})\. +/.exec(line);
  if (!m) return null;
  const text = line.slice(m[0].length);
  return text.trim() ? { ordered: true, start: Number(m[1]), text } : null;
}

/**
 * BR .1: a body as blocks. Lines in a row that are not list items make one paragraph (a `break` per
 * newline); lines in a row that are list items make one list. The newline between a paragraph and an
 * adjacent list is not a break; extra blank lines are. Whitespace inside the text is kept as written.
 */
export function parseMessage(body: string): MessageBlock[] {
  if (!body) return [];
  const blocks: MessageBlock[] = [];
  let lines: string[] = [];
  const endParagraph = () => {
    const inlines: MessageInline[] = [];
    lines.forEach((line, index) => {
      if (index > 0) inlines.push({ kind: 'break' });
      for (const inline of parseLine(line)) inlines.push(inline);
    });
    lines = [];
    if (inlines.length) blocks.push({ kind: 'paragraph', inlines });
  };
  let list: Extract<MessageBlock, { kind: 'list' }> | null = null;

  for (const line of body.replace(/\r\n?/g, '\n').split('\n')) {
    const item = listItem(line);
    if (!item) {
      list = null;
      lines.push(line);
      continue;
    }
    if (lines.length) endParagraph();
    if (!list || list.ordered !== item.ordered) {
      list = { kind: 'list', ordered: item.ordered, start: item.start, items: [] };
      blocks.push(list);
    }
    list.items.push(parseLine(item.text));
  }
  if (lines.length) endParagraph();
  return blocks;
}

function inlinesText(inlines: MessageInline[]): string {
  return inlines
    .map((i) => (i.kind === 'break' ? '\n' : i.kind === 'link' && bareLinks.has(i) ? i.href : i.text))
    .join('');
}

/**
 * BR .2: the body without its markers, for previews and notifications: a link keeps its text (a bare
 * URL stays as typed), escapes lose their backslash, list markers go. Lines stay as newlines so
 * `preview()` flattens them to spaces.
 */
export function plainText(body: string): string {
  return parseMessage(body)
    .map((b) => (b.kind === 'paragraph' ? inlinesText(b.inlines) : b.items.map(inlinesText).join('\n')))
    .join('\n');
}
