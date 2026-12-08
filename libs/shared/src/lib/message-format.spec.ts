import { MessageInline, parseMessage, plainText } from './message-format';
import { preview } from './communication';

/** The inlines of a one-paragraph body. */
function inlines(body: string): MessageInline[] {
  const [block] = parseMessage(body);
  if (block?.kind !== 'paragraph') throw new Error(`not a paragraph: ${JSON.stringify(block)}`);
  return block.inlines;
}

const t = (text: string, flags: { bold?: true; italic?: true } = {}): MessageInline => ({ kind: 'text', text, ...flags });
const B = { bold: true } as const;
const I = { italic: true } as const;
const BI = { bold: true, italic: true } as const;

/** The text a reader sees for the inlines, formats ignored. */
const shown = (list: MessageInline[]) => list.map((i) => (i.kind === 'break' ? '\n' : i.text)).join('');

describe('message format (COM-005 BR .1)', () => {
  describe('emphasis @BR-COM-005.1', () => {
    it.each<[string, string, MessageInline[]]>([
      ['bold', '**hola**', [t('hola', B)]],
      ['italic with *', '*hola*', [t('hola', I)]],
      ['italic with _', '_hola_', [t('hola', I)]],
      ['bold inside a sentence', 'Hola **mundo** feliz', [t('Hola '), t('mundo', B), t(' feliz')]],
      ['bold then punctuation', '**Gira**, viernes', [t('Gira', B), t(', viernes')]],
      ['bold with several words', '**a b c**', [t('a b c', B)]],
      ['italic nested in bold', '**a *b* c**', [t('a ', B), t('b', BI), t(' c', B)]],
      ['bold nested in italic', '*a **b** c*', [t('a ', I), t('b', BI), t(' c', I)]],
      ['bold and italic together', '***x***', [t('x', BI)]],
      ['two separate pairs', '*a* y *b*', [t('a', I), t(' y '), t('b', I)]],
      ['spaces inside, opener not followed by text', '2 * 3 * 4', [t('2 * 3 * 4')]],
      ['spaces inside **', '** a **', [t('** a **')]],
      ['opener touching but closer after a space', '*hola *', [t('*hola *')]],
      ['unpaired *', 'hola *mundo', [t('hola *mundo')]],
      ['unpaired **', '**hola', [t('**hola')]],
      ['unpaired closer', 'hola**', [t('hola**')]],
      ['unpaired _', '_hola', [t('_hola')]],
      ['intraword _', 'snake_case_name', [t('snake_case_name')]],
      ['__init__ is not read', '__init__', [t('__init__')]],
      ['_ italic after punctuation', '(_hola_)', [t('('), t('hola', I), t(')')]],
      ['mixed kinds do not pair', '*a_', [t('*a_')]],
      ['a bigger run is text', '****hola****', [t('****hola****')]],
      ['markers never pair across lines', '**hola\nmundo**', [t('**hola'), { kind: 'break' }, t('mundo**')]],
      ['HTML stays text', '<b>hola</b> <i>x</i>', [t('<b>hola</b> <i>x</i>')]],
      ['no headings, quotes or code', '# Título\n> cita\n`code`', [t('# Título'), { kind: 'break' }, t('> cita'), { kind: 'break' }, t('`code`')]],
    ])('%s', (_name, body, expected) => {
      expect(inlines(body)).toEqual(expected);
    });

    it('keeps whitespace exactly as written', () => {
      expect(inlines('  **a**   b  \n\n\t c')).toEqual([t('  '), t('a', B), t('   b  '), { kind: 'break' }, { kind: 'break' }, t('\t c')]);
    });
  });

  describe('escapes @BR-COM-005.1', () => {
    it.each([
      ['\\*no\\* es cursiva', '*no* es cursiva'],
      ['\\*\\*a\\*\\*', '**a**'],
      ['a \\_b\\_ c', 'a _b_ c'],
      ['\\[x\\]\\(y\\)', '[x](y)'],
      ['C:\\Users\\yo', 'C:\\Users\\yo'],
      ['\\- no es lista', '- no es lista'],
      ['\\1. no es lista', '1. no es lista'],
      ['precio 2\\-3', 'precio 2-3'],
    ])('%j shows %j', (body, text) => {
      const blocks = parseMessage(body);
      expect(blocks).toHaveLength(1);
      expect(blocks[0].kind).toBe('paragraph');
      expect(shown(inlines(body))).toBe(text);
      expect(inlines(body).every((i) => i.kind === 'text' && !i.bold && !i.italic)).toBe(true);
    });

    it('an escaped backslash leaves the next marker live', () => {
      expect(inlines('\\\\*a*')).toEqual([t('\\'), t('a', I)]);
    });
  });

  describe('lists @BR-COM-005.1', () => {
    it('makes bulleted lists from "- " and "* " lines, keeping formats in the items', () => {
      expect(parseMessage('- uno\n* **dos**\n- tres')).toEqual([
        { kind: 'list', ordered: false, start: 1, items: [[t('uno')], [t('dos', B)], [t('tres')]] },
      ]);
    });

    it('makes numbered lists that start at their first number', () => {
      expect(parseMessage('3. c\n4. d')).toEqual([{ kind: 'list', ordered: true, start: 3, items: [[t('c')], [t('d')]] }]);
    });

    it('does not keep the newline between a paragraph and a list', () => {
      expect(parseMessage('Traer:\n- a\n- b\nGracias')).toEqual([
        { kind: 'paragraph', inlines: [t('Traer:')] },
        { kind: 'list', ordered: false, start: 1, items: [[t('a')], [t('b')]] },
        { kind: 'paragraph', inlines: [t('Gracias')] },
      ]);
    });

    it('keeps extra blank lines', () => {
      expect(parseMessage('Hola\n\n- a')).toEqual([
        { kind: 'paragraph', inlines: [t('Hola'), { kind: 'break' }] },
        { kind: 'list', ordered: false, start: 1, items: [[t('a')]] },
      ]);
      expect(parseMessage('a\n\nb')).toEqual([{ kind: 'paragraph', inlines: [t('a'), { kind: 'break' }, { kind: 'break' }, t('b')] }]);
    });

    it('a bulleted and a numbered list in a row are two lists', () => {
      expect(parseMessage('- a\n1. b').map((b) => b.kind === 'list' && b.ordered)).toEqual([false, true]);
    });

    it.each(['-sin espacio', '*hola*', '**bold**', '-', '- ', '1.sin espacio', '1. ', ' - sangrado', '1) no'])('%j is not a list', (body) => {
      expect(parseMessage(body).every((b) => b.kind === 'paragraph')).toBe(true);
    });

    it('treats CRLF like LF', () => {
      expect(parseMessage('a\r\n- b')).toEqual(parseMessage('a\n- b'));
    });

    it('an empty body has no blocks', () => {
      expect(parseMessage('')).toEqual([]);
    });
  });

  describe('links @BR-COM-005.1', () => {
    const link = (text: string, href: string, flags: { bold?: true; italic?: true } = {}): MessageInline => ({ kind: 'link', text, href, ...flags });

    it.each([
      ['[Biomuseo](https://biomuseo.org)', [link('Biomuseo', 'https://biomuseo.org')]],
      ['[a](http://x.org/p?q=1#h)', [link('a', 'http://x.org/p?q=1#h')]],
      ['[correo](mailto:a@b.com)', [link('correo', 'mailto:a@b.com')]],
      ['[a](HTTPS://X.ORG)', [link('a', 'HTTPS://X.ORG')]],
      ['[a](https://x.org/a_(b))', [link('a', 'https://x.org/a_(b)')]],
      ['ver [a](https://x.org) y [b](https://y.org).', [t('ver '), link('a', 'https://x.org'), t(' y '), link('b', 'https://y.org'), t('.')]],
      ['[**a**](https://x.org)', [link('**a**', 'https://x.org')]],
      ['**[a](https://x.org)**', [link('a', 'https://x.org', B)]],
      ['*ver https://x.org/a ya*', [t('ver ', I), link('x.org/a', 'https://x.org/a', I), t(' ya', I)]],
    ])('%j', (body, expected) => {
      expect(inlines(body)).toEqual(expected);
    });

    it.each([
      '[x](javascript:alert(1))',
      '[x](JaVaScRiPt:alert(1))',
      '[x](data:text/html;base64,PHNjcmlwdD4=)',
      '[x](vbscript:msgbox(1))',
      '[x](file:///etc/passwd)',
      '[x](ftp://x.org)',
      '[x](/relativo)',
      '[x](//x.org)',
      '[x](x.org)',
      '[x](https:)',
      '[x](https://)',
      '[x](mailto:)',
      '[x]( https://x.org)',
      '[x](https://x.org/a b)',
      '[](https://x.org)',
      '[x]()',
      '[x] (https://x.org)',
      '[x](https://x.org',
      '[x',
    ])('%j makes no [text](url) link and stays as typed', (body) => {
      const list = inlines(body);
      // A bare URL inside may still become a link, but the brackets and text never do.
      expect(list.some((i) => i.kind === 'link' && (i.text === 'x' || i.text === ''))).toBe(false);
      expect(plainText(body)).toBe(body);
    });

    it.each(['javascript:alert(1)', 'data:text/html,<b>x</b>', 'www.example.com', 'ftp://x.org', 'xhttps://x.org', 'tel:123'])(
      'a bare %j is plain text',
      (body) => {
        expect(inlines(body)).toEqual([t(body)]);
      },
    );

    it('a bare URL reads its host and path without the scheme', () => {
      expect(inlines('https://example.com/x')).toEqual([link('example.com/x', 'https://example.com/x')]);
      expect(inlines('http://example.com')).toEqual([link('example.com', 'http://example.com')]);
      expect(inlines('HTTPS://Example.com/Q?a=1')).toEqual([link('Example.com/Q?a=1', 'HTTPS://Example.com/Q?a=1')]);
      expect(inlines('mailto:ana@x.org')).toEqual([link('ana@x.org', 'mailto:ana@x.org')]);
    });

    it.each([
      ['Mira https://example.com/x.', 'https://example.com/x', '.'],
      ['(https://example.com/x)', 'https://example.com/x', ')'],
      ['https://example.com/x, y', 'https://example.com/x', ', y'],
      ['¿ya https://example.com/x?', 'https://example.com/x', '?'],
      ['https://example.com/x!!', 'https://example.com/x', '!!'],
      ['https://example.com/a;', 'https://example.com/a', ';'],
      ['https://example.com/w/A_(b).', 'https://example.com/w/A_(b)', '.'],
    ])('does not swallow trailing punctuation: %j', (body, href, after) => {
      const list = inlines(body);
      const found = list.find((i) => i.kind === 'link');
      expect(found).toMatchObject({ href });
      expect(shown(list).endsWith(after)).toBe(true);
    });

    it('a bare URL inside bold ends before the closing marker', () => {
      expect(inlines('**https://x.org/a**, ya')).toEqual([link('x.org/a', 'https://x.org/a', B), t(', ya')]);
    });
  });

  describe('very long and hostile bodies (§8) @BR-COM-005.1', () => {
    const fast = (body: string) => {
      const start = performance.now();
      const blocks = parseMessage(body);
      plainText(body);
      expect(performance.now() - start).toBeLessThan(500);
      return blocks;
    };

    it.each<[string, string]>([
      ['asterisks only', '*'.repeat(10000)],
      ['underscores only', '_'.repeat(10000)],
      ['*a repeated', '*a'.repeat(5000)],
      ['_a repeated', ' _a'.repeat(3333)],
      ['**a** repeated', '**a** '.repeat(1666)],
      ['alternating kinds', '*a_ '.repeat(2500)],
      ['one long line without spaces', 'x'.repeat(10000)],
      ['brackets', '['.repeat(10000)],
      ['open links', '[a]('.repeat(2500)],
      ['links with no end', `[a](https://${'x'.repeat(9900)}`],
      ['parentheses', '('.repeat(5000) + ')'.repeat(5000)],
      ['schemes', 'https://'.repeat(1250)],
      ['backslashes', '\\'.repeat(10000)],
      ['list lines', '- *a\n'.repeat(2000)],
      ['empty lines', '\n'.repeat(10000)],
    ])('%s', (_name, body) => {
      expect(body.length).toBeLessThanOrEqual(10000);
      fast(body);
    });

    it('long runs and lines stay literal', () => {
      expect(inlines('*'.repeat(10000))).toEqual([t('*'.repeat(10000))]);
      expect(inlines('x'.repeat(10000))).toEqual([t('x'.repeat(10000))]);
      expect(shown(inlines('*a'.repeat(5000)))).toBe('a'.repeat(5000));
    });

    it('never yields a link that is not https, http or mailto', () => {
      const body = ['[a](javascript:x)', 'data:x', '[b](https://ok.org)', '<a href="javascript:x">', 'mailto:a@b.c'].join('\n');
      const hrefs = inlines(body).flatMap((i) => (i.kind === 'link' ? [i.href] : []));
      expect(hrefs).toEqual(['https://ok.org', 'mailto:a@b.c']);
    });
  });

  describe('acceptance examples @BR-COM-005.1', () => {
    it('formats render in a post', () => {
      expect(parseMessage('**Gira al Biomuseo**, viernes 12.\nTraer:\n- Permiso firmado\n- B/. 8.00')).toEqual([
        { kind: 'paragraph', inlines: [t('Gira al Biomuseo', B), t(', viernes 12.'), { kind: 'break' }, t('Traer:')] },
        { kind: 'list', ordered: false, start: 1, items: [[t('Permiso firmado')], [t('B/. 8.00')]] },
      ]);
    });

    it('only paired markers count', () => {
      expect(inlines('2 * 3 * 4')).toEqual([t('2 * 3 * 4')]);
      expect(inlines('\\*no\\* es cursiva')).toEqual([t('*no* es cursiva')]);
      expect(inlines('*hola*')).toEqual([t('hola', I)]);
    });

    it('links are safe', () => {
      expect(inlines('[Biomuseo](https://biomuseo.org)')).toEqual([{ kind: 'link', text: 'Biomuseo', href: 'https://biomuseo.org' }]);
      expect(inlines('javascript:alert(1)')).toEqual([t('javascript:alert(1)')]);
      expect(inlines('https://example.com/x')).toEqual([{ kind: 'link', text: 'example.com/x', href: 'https://example.com/x' }]);
    });
  });
});

describe('plain text (COM-005 BR .2)', () => {
  it.each([
    ['**Gira**', 'Gira'],
    ['*a* y _b_ y ***c***', 'a y b y c'],
    ['2 * 3 * 4', '2 * 3 * 4'],
    ['\\*no\\* es cursiva', '*no* es cursiva'],
    ['[Biomuseo](https://biomuseo.org) hoy', 'Biomuseo hoy'],
    ['Mira https://example.com/x.', 'Mira https://example.com/x.'],
    ['[x](javascript:alert(1))', '[x](javascript:alert(1))'],
    ['- a\n- b', 'a\nb'],
    ['1. a\n2. b', 'a\nb'],
    ['Traer:\n- a', 'Traer:\na'],
    ['hola\n\nmundo', 'hola\n\nmundo'],
    ['sin formato', 'sin formato'],
    ['', ''],
  ])('%j reads %j @BR-COM-005.2', (body, text) => {
    expect(plainText(body)).toBe(text);
  });

  it('gives the channel list preview of the first scenario @FR-COM-005.2 @BR-COM-005.2', () => {
    const body = '**Gira al Biomuseo**, viernes 12.\nTraer:\n- Permiso firmado\n- B/. 8.00';
    expect(preview(body)).toBe('Gira al Biomuseo, viernes 12. Traer: Permiso firmado B/. 8.00');
  });

  it('cuts previews after the markers are gone @BR-COM-005.2', () => {
    expect(preview('**abcdefghij**', 5)).toBe('abcd…');
    expect(preview('**abcde**', 5)).toBe('abcde');
  });

  it('keeps plain previews as before @BR-COM-005.2', () => {
    expect(preview('  Hola \n\n  mundo ')).toBe('Hola mundo');
  });

  it('is fast on long bodies', () => {
    const start = performance.now();
    plainText('*a'.repeat(5000));
    plainText('**a** [b](https://x.org) '.repeat(400));
    expect(performance.now() - start).toBeLessThan(500);
  });
});
