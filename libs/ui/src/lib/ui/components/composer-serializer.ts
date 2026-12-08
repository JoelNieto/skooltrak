import { linkDisplayText, MessageBlock, MessageInline, parseMessage } from '@/shared';

/**
 * COM-005 BR .3: what `lib-composer` writes and reads. The editor's document is reduced to the BR .1
 * text (`serializeDoc`) and a stored body is read back into a document (`messageToDoc`), using the
 * same parser the readers use, so what a teacher sees while writing is what a member will see.
 *
 *   **bold**  *italic*  - bullets  1. numbers  [text](https://…) or the bare https://…
 *
 * One line per paragraph, `\n` between them; a hard break is also `\n`. Marker characters the parser
 * would read as formats are escaped with a backslash, only there (`2 * 3 * 4`, `snake_case` and
 * `#MAT7-12` are stored as typed). Lists are one level deep and one line per item.
 */

/** The part of a ProseMirror JSON node the composer's schema uses. */
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

const ESCAPABLE = '\\*_[]()-';
const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);
const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

interface Segment {
  text: string;
  bold: boolean;
  italic: boolean;
  href?: string;
}

type Unit = { k: 'text'; s: string } | { k: 'link'; s: string } | { k: 'mark'; s: string } | { k: 'nl' };

const unitFirst = (u: Unit | undefined) => (u && u.k !== 'nl' ? u.s[0] : undefined);
const unitLast = (u: Unit | undefined) => (u && u.k !== 'nl' ? u.s[u.s.length - 1] : undefined);

const blank = (text: string): Segment => ({ text, bold: false, italic: false });

/** A link's own whitespace stays outside the brackets. */
function linkEdges(seg: Segment): Segment[] {
  if (!seg.href) return [seg];
  const lead = /^\s*/.exec(seg.text)?.[0] ?? '';
  if (lead.length === seg.text.length) return [blank(seg.text)];
  const trail = /\s*$/.exec(seg.text)?.[0] ?? '';
  const out: Segment[] = [];
  if (lead) out.push(blank(lead));
  out.push({ ...seg, text: seg.text.slice(lead.length, seg.text.length - trail.length) });
  if (trail) out.push(blank(trail));
  return out;
}

/**
 * Whitespace at the edges of a bold (or italic) run would stop its marker from touching the text, so
 * it moves outside: `**Hola **mundo` is stored `**Hola** mundo`. Runs end at a line break.
 */
function trimRuns(segments: (Segment | 'nl')[], mark: 'bold' | 'italic'): (Segment | 'nl')[] {
  const out: (Segment | 'nl')[] = [];
  let i = 0;
  while (i < segments.length) {
    const first = segments[i];
    if (first === 'nl' || !first[mark]) {
      out.push(first);
      i++;
      continue;
    }
    let end = i;
    while (end < segments.length) {
      const seg = segments[end];
      if (seg === 'nl' || !seg[mark]) break;
      end++;
    }
    const run = segments.slice(i, end) as Segment[];
    const head: Segment[] = [];
    const tail: Segment[] = [];
    while (run.length && !run[0].text.trim()) head.push({ ...(run.shift() as Segment), [mark]: false });
    while (run.length && !run[run.length - 1].text.trim()) tail.unshift({ ...(run.pop() as Segment), [mark]: false });
    if (run.length) {
      const lead = /^\s*/.exec(run[0].text)?.[0] ?? '';
      if (lead) {
        head.push({ ...run[0], text: lead, [mark]: false });
        run[0] = { ...run[0], text: run[0].text.slice(lead.length) };
      }
      const last = run[run.length - 1];
      const trail = /\s*$/.exec(last.text)?.[0] ?? '';
      if (trail) {
        tail.unshift({ ...last, text: trail, [mark]: false });
        run[run.length - 1] = { ...last, text: last.text.slice(0, last.text.length - trail.length) };
      }
    }
    out.push(...head, ...run, ...tail);
    i = end;
  }
  return out;
}

function escapeLinkText(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '[' || c === ']') out += `\\${c}`;
    else if (c === '\\' && (i === text.length - 1 || ESCAPABLE.includes(text[i + 1]))) out += '\\\\';
    else out += c;
  }
  return out;
}

/** The link as the parser would read it back unchanged: a single link, with this href. */
function readsAsLink(line: string, href: string): boolean {
  const blocks = parseMessage(line);
  const first = blocks[0];
  return (
    blocks.length === 1 &&
    first.kind === 'paragraph' &&
    first.inlines.length === 1 &&
    first.inlines[0].kind === 'link' &&
    first.inlines[0].href === href
  );
}

/** What may follow a bare address without the parser taking it for part of the address. */
function bareMayEndBefore(href: string, next: string | undefined): boolean {
  if (next === undefined || isSpace(next)) return true;
  if (next === ')') return (href.match(/\(/g)?.length ?? 0) <= (href.match(/\)/g)?.length ?? 0);
  return '.,;:!?\'"]'.includes(next);
}

function linkUnit(seg: Segment, prev: string | undefined, next: string | undefined): string {
  const href = seg.href as string;
  const display = linkDisplayText(href);
  if ((seg.text === href || seg.text === display) && !isWord(prev) && bareMayEndBefore(href, next) && readsAsLink(href, href)) {
    return href;
  }
  const md = `[${escapeLinkText(seg.text)}](${href})`;
  return readsAsLink(md, href) ? md : escapeLinkText(seg.text);
}

/** What surrounds a piece of text, to tell which marker characters in it the parser would read. */
interface Around {
  prev: string | undefined;
  next: string | undefined;
  /** The text of the line that follows, to see whether a `[` could open a link. */
  rest: string;
  lineStart: boolean;
  /** A format marker (or link) is right before / after: a `*` there would join its run. */
  markBefore: boolean;
  markAfter: boolean;
}

function escapeText(s: string, { prev, next, rest, lineStart, markBefore, markAfter }: Around): string {
  let out = '';
  let i = 0;
  if (lineStart) {
    if (/^[-*] /.test(s)) {
      out += `\\${s[0]}`;
      i = 1;
    } else if (/^\d{1,9}\. /.test(s)) {
      out += '\\';
    }
  }
  while (i < s.length) {
    const c = s[i];
    const before = i > 0 ? s[i - 1] : prev;
    if (c === '\\') {
      const after = i + 1 < s.length ? s[i + 1] : next;
      const digitAtStart = lineStart && i === 0 && after !== undefined && /\d/.test(after);
      out += after !== undefined && (ESCAPABLE.includes(after) || digitAtStart) ? '\\\\' : c;
      i += 1;
    } else if (c === '*' || c === '_') {
      let j = i;
      while (s[j] === c) j++;
      const after = j < s.length ? s[j] : next;
      const n = j - i;
      const touchesMark = (i === 0 && markBefore) || (j === s.length && markAfter);
      const sized = c === '*' ? n <= 3 : n === 1;
      const canOpen = sized && after !== undefined && !isSpace(after) && (c === '*' || !isWord(before));
      const canClose = sized && before !== undefined && !isSpace(before) && (c === '*' || !isWord(after));
      out += touchesMark || canOpen || canClose ? `\\${c}`.repeat(n) : s.slice(i, j);
      i = j;
    } else if (c === '[') {
      out += (s.slice(i) + rest).includes('](') ? '\\[' : c;
      i += 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/** The inline content of one paragraph or list item as BR .1 text (a hard break is `\n`). */
function serializeInline(nodes: DocNode[], inList: boolean): string {
  let segments: (Segment | 'nl')[] = [];
  for (const node of nodes) {
    if (node.type === 'hardBreak') {
      segments.push(inList ? { text: ' ', bold: false, italic: false } : 'nl');
    } else if (node.type === 'text' && node.text) {
      const marks = node.marks ?? [];
      const seg: Segment = {
        text: node.text,
        bold: marks.some((m) => m.type === 'bold'),
        italic: marks.some((m) => m.type === 'italic'),
        href: marks.find((m) => m.type === 'link')?.attrs?.['href'] as string | undefined,
      };
      segments.push(...linkEdges(seg));
    }
  }
  segments = trimRuns(trimRuns(segments, 'bold'), 'italic');

  // Marks open and close around runs, never across a line.
  const units: Unit[] = [];
  const raw: (Segment | null)[] = [];
  const open: ('b' | 'i')[] = [];
  const add = (u: Unit, seg: Segment | null = null) => {
    units.push(u);
    raw.push(seg);
  };
  const closeAll = () => {
    while (open.length) add({ k: 'mark', s: open.pop() === 'b' ? '**' : '*' });
  };
  for (const seg of segments) {
    if (seg === 'nl') {
      closeAll();
      add({ k: 'nl' });
      continue;
    }
    const want = new Set<'b' | 'i'>();
    if (seg.bold) want.add('b');
    if (seg.italic) want.add('i');
    const reopen: ('b' | 'i')[] = [];
    while (open.some((m) => !want.has(m))) {
      const top = open.pop() as 'b' | 'i';
      add({ k: 'mark', s: top === 'b' ? '**' : '*' });
      if (want.has(top)) reopen.push(top);
    }
    for (const m of reopen.reverse()) {
      open.push(m);
      add({ k: 'mark', s: m === 'b' ? '**' : '*' });
    }
    for (const m of ['b', 'i'] as const) {
      if (want.has(m) && !open.includes(m)) {
        open.push(m);
        add({ k: 'mark', s: m === 'b' ? '**' : '*' });
      }
    }
    add(seg.href ? { k: 'link', s: seg.text } : { k: 'text', s: seg.text }, seg);
  }
  closeAll();

  let out = '';
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    const seg = raw[i];
    if (unit.k === 'nl') out += '\n';
    else if (unit.k === 'mark') out += unit.s;
    else {
      const prevUnit = units[i - 1];
      const nextUnit = units[i + 1];
      const prev = unitLast(prevUnit);
      const next = unitFirst(nextUnit);
      if (unit.k === 'link' && seg) {
        out += linkUnit(seg, prev, next);
      } else {
        const rest = units
          .slice(i + 1)
          .filter((u) => u.k === 'text')
          .map((u) => (u as { s: string }).s)
          .join('');
        out += escapeText(unit.s, {
          prev,
          next,
          rest,
          lineStart: !inList && (i === 0 || prevUnit?.k === 'nl'),
          markBefore: prevUnit?.k === 'mark',
          markAfter: nextUnit?.k === 'mark' || nextUnit?.k === 'link',
        });
      }
    }
  }
  return out;
}

/** A document of paragraphs and one-level lists, as the BR .1 text. Blank documents are `''`. */
export function serializeDoc(doc: DocNode): string {
  const lines: string[] = [];
  for (const block of doc.content ?? []) {
    if (block.type === 'paragraph') {
      lines.push(serializeInline(block.content ?? [], false));
    } else if (block.type === 'bulletList' || block.type === 'orderedList') {
      const ordered = block.type === 'orderedList';
      const start = typeof block.attrs?.['start'] === 'number' ? (block.attrs['start'] as number) : 1;
      let n = start;
      for (const item of block.content ?? []) {
        const paragraph = (item.content ?? []).find((c) => c.type === 'paragraph');
        const text = serializeInline(paragraph?.content ?? [], true).trimStart();
        if (!text.trim()) continue;
        lines.push(`${ordered ? `${n}.` : '-'} ${text}`);
        n++;
      }
    }
  }
  const text = lines.join('\n');
  return text.trim() ? text : '';
}

function inlineNodes(inlines: MessageInline[]): DocNode[] {
  const nodes: DocNode[] = [];
  for (const inline of inlines) {
    if (inline.kind === 'break' || !inline.text) continue;
    const marks: NonNullable<DocNode['marks']> = [];
    if (inline.bold) marks.push({ type: 'bold' });
    if (inline.italic) marks.push({ type: 'italic' });
    if (inline.kind === 'link') marks.push({ type: 'link', attrs: { href: inline.href } });
    nodes.push({ type: 'text', text: inline.text, ...(marks.length ? { marks } : {}) });
  }
  return nodes;
}

const paragraph = (content: DocNode[]): DocNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) });

/** A stored body as an editor document: one paragraph per line, one list item per item. */
export function messageToDoc(body: string): DocNode {
  const content: DocNode[] = [];
  for (const block of parseMessage(body) as MessageBlock[]) {
    if (block.kind === 'list') {
      content.push({
        type: block.ordered ? 'orderedList' : 'bulletList',
        ...(block.ordered ? { attrs: { start: block.start } } : {}),
        content: block.items.map((item) => ({ type: 'listItem', content: [paragraph(inlineNodes(item))] })),
      });
      continue;
    }
    let line: MessageInline[] = [];
    for (const inline of block.inlines) {
      if (inline.kind === 'break') {
        content.push(paragraph(inlineNodes(line)));
        line = [];
      } else line.push(inline);
    }
    content.push(paragraph(inlineNodes(line)));
  }
  return { type: 'doc', content: content.length ? content : [paragraph([])] };
}
