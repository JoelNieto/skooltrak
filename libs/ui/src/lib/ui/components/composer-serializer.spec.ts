import { messageToDoc, serializeDoc, DocNode } from './composer-serializer';

const text = (t: string, ...marks: string[]): DocNode => ({
  type: 'text',
  text: t,
  ...(marks.length ? { marks: marks.map((m) => (m.startsWith('http') || m.startsWith('mailto') ? { type: 'link', attrs: { href: m } } : { type: m })) } : {}),
});
const p = (...content: DocNode[]): DocNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content });
const ul = (...items: DocNode[][]): DocNode => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [p(...i)] })),
});
const ol = (start: number, ...items: DocNode[][]): DocNode => ({
  type: 'orderedList',
  attrs: { start },
  content: items.map((i) => ({ type: 'listItem', content: [p(...i)] })),
});
const br: DocNode = { type: 'hardBreak' };

/** COM-005 BR .1 and .3: the text the editor writes and reads back. */
describe('composer serializer', () => {
  describe('writing', () => {
    it('stores the slice example exactly @BR-COM-005.3', () => {
      expect(serializeDoc(doc(p(text('Gira', 'bold')), ul([text('uno')], [text('dos')])))).toBe('**Gira**\n- uno\n- dos');
    });

    it('writes a line per paragraph and a line per hard break', () => {
      expect(serializeDoc(doc(p(text('Hola')), p(text('a'), br, text('b')), p(), p(text('fin'))))).toBe('Hola\na\nb\n\nfin');
    });

    it('writes numbered lists from their start and skips empty items', () => {
      expect(serializeDoc(doc(ol(3, [text('c')], [], [text('d')])))).toBe('3. c\n4. d');
    });

    it('writes bold, italic and both, nesting the marks', () => {
      expect(serializeDoc(doc(p(text('a '), text('b', 'bold'), text(' c '), text('d', 'italic'))))).toBe('a **b** c *d*');
      expect(serializeDoc(doc(p(text('x', 'bold', 'italic'))))).toBe('***x***');
      expect(serializeDoc(doc(p(text('a', 'bold'), text('b', 'bold', 'italic'), text('c', 'bold'))))).toBe('**a*b*c**');
    });

    it('keeps the spaces of a formatted run outside its markers', () => {
      expect(serializeDoc(doc(p(text('Hola ', 'bold'), text('mundo'))))).toBe('**Hola** mundo');
      expect(serializeDoc(doc(p(text('a'), text(' ', 'bold'), text('b'))))).toBe('a b');
    });

    it('never lets a format cross a line', () => {
      expect(serializeDoc(doc(p(text('a', 'bold'), br, text('b', 'bold'))))).toBe('**a**\n**b**');
    });

    it('writes links, bare when the text is the address', () => {
      expect(serializeDoc(doc(p(text('mira ', ), text('la guía', 'https://colegio.edu/guia'))))).toBe('mira [la guía](https://colegio.edu/guia)');
      expect(serializeDoc(doc(p(text('mira '), text('https://colegio.edu/guia', 'https://colegio.edu/guia'))))).toBe('mira https://colegio.edu/guia');
      expect(serializeDoc(doc(p(text('colegio.edu', 'https://colegio.edu'))))).toBe('https://colegio.edu');
      expect(serializeDoc(doc(p(text('ana@colegio.edu', 'mailto:ana@colegio.edu'))))).toBe('mailto:ana@colegio.edu');
    });

    it('uses the long form when a bare address would swallow the text after it', () => {
      expect(serializeDoc(doc(p(text('https://a.edu', 'https://a.edu'), text('x'))))).toBe('[https://a.edu](https://a.edu)x');
    });

    it('stores literal marker characters as typed where they are not formats', () => {
      for (const t of ['2 * 3 * 4', 'snake_case_name', '#MAT7-12 hasta el viernes', 'C# y a-b', 'a_b_c', '__init__', '5 - 3', 'a ** b']) {
        expect(serializeDoc(doc(p(text(t))))).toBe(t);
      }
    });

    it('escapes the markers the parser would read', () => {
      expect(serializeDoc(doc(p(text('*hola*'))))).toBe('\\*hola\\*');
      expect(serializeDoc(doc(p(text('_hola_'))))).toBe('\\_hola\\_');
      expect(serializeDoc(doc(p(text('[a](https://x.edu)'))))).toBe('\\[a](https://x.edu)');
      expect(serializeDoc(doc(p(text('a\\*b'))))).toBe('a\\\\\\*b');
    });

    it('escapes a paragraph that would read as a list', () => {
      expect(serializeDoc(doc(p(text('- uno'))))).toBe('\\- uno');
      expect(serializeDoc(doc(p(text('* uno'))))).toBe('\\* uno');
      expect(serializeDoc(doc(p(text('1. uno'))))).toBe('\\1. uno');
      expect(serializeDoc(doc(p(text('a'), br, text('- b'))))).toBe('a\n\\- b');
    });

    it('does not escape a literal * next to bold text', () => {
      expect(serializeDoc(doc(p(text('*', ), text('x', 'bold'))))).toBe('\\***x**');
    });

    it('is empty for a blank document', () => {
      expect(serializeDoc(doc(p()))).toBe('');
      expect(serializeDoc(doc(p(), p()))).toBe('');
    });
  });

  describe('round trip (serialize(parse(x)) === x)', () => {
    const bodies = [
      '',
      'Hola a todos',
      '**Gira**\n- uno\n- dos',
      'Recuerden *traer* la **guía** y ***ambas***',
      'Texto\n\nOtro párrafo\n1. uno\n2. dos',
      '3. tres\n4. cuatro',
      'mira [la guía](https://colegio.edu/guia) o https://colegio.edu/otra y mailto:ana@colegio.edu',
      '2 * 3 * 4 y snake_case y #MAT7-12',
      '\\*hola\\* \\_x\\_ y \\[no](https://x.edu)',
      '\\- no es lista\n\\1. ni esta',
      'Ruta C:\\temp',
      'a\n\nb',
      '¿Quién trae **papel**?',
      '**negrita con [enlace](https://colegio.edu)**',
    ];
    for (const body of bodies) {
      it(JSON.stringify(body), () => {
        expect(serializeDoc(messageToDoc(body))).toBe(body);
      });
    }
  });

  describe('reading', () => {
    it('loads each line as a paragraph and a list as list items', () => {
      expect(messageToDoc('**Gira**\n- uno\n- dos')).toEqual({
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Gira', marks: [{ type: 'bold' }] }] },
          {
            type: 'bulletList',
            content: [
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'uno' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'dos' }] }] },
            ],
          },
        ],
      });
    });

    it('reads links with their address and numbered lists with their start', () => {
      const d = messageToDoc('[guía](https://a.edu)\n5. cinco');
      expect(d.content?.[0].content?.[0]).toEqual({
        type: 'text',
        text: 'guía',
        marks: [{ type: 'link', attrs: { href: 'https://a.edu' } }],
      });
      expect(d.content?.[1]).toMatchObject({ type: 'orderedList', attrs: { start: 5 } });
    });

    it('is one empty paragraph for an empty body', () => {
      expect(messageToDoc('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
    });
  });
});
