import { cleanRichText as clean, hasRichText } from './rich-text';

const LINK = 'target="_blank" rel="noopener noreferrer nofollow"';

/** As the editor's extensions write them (`renderHTML`). */
const EDITOR_SAMPLES: [string, string][] = [
  ['paragraph', '<p>Explica la fotosíntesis.</p>'],
  ['headings', '<h1>a</h1><h2>b</h2><h3>c</h3><h4>d</h4><h5>e</h5><h6>f</h6>'],
  ['marks', '<p><strong>a</strong> <em>b</em> <u>c</u> <s>d</s> <code>e</code> <mark>f</mark></p>'],
  ['nested marks', '<p><strong><em><u>a</u></em></strong></p>'],
  ['code block', '<pre><code>if (x &lt; 5 &amp;&amp; y &gt; 2) {\n  go();\n}</code></pre>'],
  ['quote', '<blockquote><p>a</p><p>b</p></blockquote>'],
  ['bullets', '<ul><li><p>a</p></li><li><p>b</p><ul><li><p>c</p></li></ul></li></ul>'],
  ['numbers', '<ol start="3"><li><p>a</p></li></ol>'],
  ['break and rule', '<p>a<br>b</p><hr><p>c</p>'],
  ['link', `<p><a ${LINK} href="https://example.com/a?b=1&amp;c=2">sitio</a></p>`],
  ['mail link', `<p><a ${LINK} href="mailto:profe@example.com">correo</a></p>`],
  [
    'alignment',
    '<h2 style="text-align: center;">a</h2><p style="text-align: right;">b</p><p style="text-align: justify;">c</p>',
  ],
  [
    'table',
    '<table><colgroup><col><col></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>a</p></th>' +
      '<th colspan="1" rowspan="1" colwidth="120"><p>b</p></th></tr><tr><td colspan="2" rowspan="1" colwidth="100,120">' +
      '<p>c</p></td></tr></tbody></table>',
  ],
  ['special characters', '<p>a &amp; b &lt; c &gt; d&nbsp;"e" \'f\' ¿ñ? 😀</p>'],
];

const HOSTILE = [
  '<script>alert(1)</script>hola',
  '<SCRIPT SRC=//evil.test/x.js></SCRIPT>hola',
  '<script>a</script\n>hola<script>b',
  '<scr<script>ipt>alert(1)</scr</script>ipt>',
  '<<script>script>alert(1)<</script>/script>',
  '<<p>>a<</p>>',
  '<<<<<<<',
  '<img src=x onerror=alert(1)>hola',
  '<p onclick="alert(1)" onmouseover=alert(2) class=x id=y data-a="b">a</p>',
  '<a href=javascript:alert(1)>a</a>',
  '<a href="JaVaScRiPt:alert(1)">a</a>',
  '<a href="&#106;avascript:alert(1)">a</a>',
  '<a href="&#x6A;&#x61;vascript:alert(1)">a</a>',
  '<a href="&#0000106avascript:alert(1)">a</a>',
  '<a href="java\tscript:alert(1)">a</a>',
  '<a href="java&#10;script:alert(1)">a</a>',
  '<a href="java&Tab;script:alert(1)">a</a>',
  '<a href="javascript&colon;alert(1)">a</a>',
  '<a href=" \u0001 javascript:alert(1)">a</a>',
  '<a href="java\u0000script:alert(1)">a</a>',
  '<a href="data:text/html;base64,PHNjcmlwdD4=">a</a>',
  '<a href="vbscript:x">a</a>',
  '<a href="//evil.test">a</a>',
  '<a href="/relative">a</a>',
  '<a href="javascript:alert(1)" href="https://ok.test">a</a>',
  '<a href=https://ok.test/"onmouseover="alert(1)>a</a>',
  '<a href=\'https://ok.test/"><script>alert(1)</script>\'>a</a>',
  '<a title="><script>alert(1)</script>" href="https://ok.test">a</a>',
  '<p style="background:url(javascript:alert(1));text-align:center;position:fixed">a</p>',
  '<p style="text-align: expression(alert(1))">a</p>',
  '<td colspan="1 onload=alert(1)" rowspan=-1 colwidth="a">a</td>',
  '<ol start="1\\" onclick=\\"alert(1)"><li>a</li></ol>',
  '<svg><script>alert(1)</script></svg>a',
  '<svg><p><style><img src=x onerror=alert(1)></style></p></svg>a',
  '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></mglyph></table></mtext></math>a',
  '<form><math><mtext></form><form><mglyph><svg><mtext><textarea><path id="</textarea><img onerror=alert(1) src>">a',
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>">a</noscript>b',
  '<template><template></template><img src=x onerror=alert(1)></template>a',
  '<textarea></textarea ><title></title><xmp><p></xmp>a',
  '<iframe src=javascript:alert(1)>x</iframe>a<object data=x><object></object>y</object>b',
  '<!--><img src=x onerror=alert(1)>-->a',
  '<!-- <p> --!><p>b</p><!---->c',
  '<!-- sin cerrar <script>alert(1)</script>',
  '<![CDATA[<img src=x onerror=alert(1)>]]>a<?xml <x> ?>b<!DOCTYPE html>c',
  '</ x><//></>a</p></br>',
  '<p a="sin cerrar>hola',
  '<p>hola<b',
  '<scr\u0000ipt>alert(1)</scr\u0000ipt>',
  '<p\u0000 onclick=x>a</p>',
  '\u0000<\u0000p>a\u0000',
  '<p =x ="y" a=b/>c',
  '<p/onclick=alert(1)//>a',
  '&lt;script&gt;alert(1)&lt;/script&gt;',
  '&amp;lt;img src=x&amp;gt; &copy; &nope; &#999999999; &#0; &#xD800; &',
  '<ul><li>a<li>b</ul><table><tr><td>c<td>d<tr><td>e</table>',
  '<a href="https://a.test"><table><tr><td><a href="https://b.test">x</a></td></tr></table></a>',
  '<p><h1><p>a</h2><li><p><blockquote>b</p></li>',
  '<strong><em>a</strong>b</em>',
  `${'<ul><li>'.repeat(200)}a${'</li></ul>'.repeat(200)}`,
];

/** Every `<` of the output starts one of the literal tags, with only the allowed attributes. */
const SAFE_TAG =
  /<\/(?:p|h[1-6]|strong|em|u|s|code|pre|blockquote|ul|ol|li|mark|a|table|colgroup|tbody|thead|tr|th|td)>|<(?:br|hr|col)>|<(?:p|h[1-6])(?: style="text-align: (?:left|center|right|justify);")?>|<(?:strong|em|u|s|code|pre|blockquote|ul|li|mark|table|colgroup|tbody|thead|tr)>|<ol(?: start="-?\d+")?>|<t[dh](?: colspan="\d+")?(?: rowspan="\d+")?(?: colwidth="[\d,]+")?(?: style="text-align: (?:left|center|right|justify);")?>|<a target="_blank" rel="noopener noreferrer nofollow" href="(?:https?|mailto):[^"<>]*">/gi;

function expectSafe(output: string) {
  expect(output.replace(SAFE_TAG, '')).not.toMatch(/[<>]/);
  // Well nested.
  const open: string[] = [];
  for (const [tag, close, name] of output.matchAll(/<(\/?)([a-z0-9]+)[^>]*>/g)) {
    if (close) expect([tag, open.pop()]).toEqual([tag, name]);
    else if (!['br', 'hr', 'col'].includes(name)) open.push(name);
  }
  expect(open).toEqual([]);
}

describe('cleanRichText (ACA-004 BR .20)', () => {
  it.each(EDITOR_SAMPLES)('passes the editor’s %s through as it is', (_name, html) => {
    expect(clean(html)).toBe(html);
  });

  it('drops the widths, classes and styles the list doesn’t have, keeping the text', () => {
    expect(
      clean('<table style="min-width: 50px"><colgroup><col style="min-width: 25px"></colgroup><tbody></tbody></table>a'),
    ).toBe('<table><colgroup><col></colgroup><tbody></tbody></table>a');
    expect(clean('<pre><code class="language-js">a</code></pre>')).toBe('<pre><code>a</code></pre>');
  });

  it('keeps the text of an unknown tag', () => {
    expect(clean('<div><font color=red>Hola</font> <b>mundo</b></div>')).toBe('Hola mundo');
  });

  it.each([
    ['script', '<script>x</script>'],
    ['style', '<style>x</style>'],
    ['iframe', '<iframe>x</iframe>'],
    ['object', '<object>x</object>'],
    ['svg', '<svg><text>x</text></svg>'],
    ['math', '<math><mi>x</mi></math>'],
    ['template', '<template><p>x</p></template>'],
    ['noscript', '<noscript>x</noscript>'],
    ['textarea', '<textarea>x</textarea>'],
    ['title', '<title>x</title>'],
    ['xmp', '<xmp>x</xmp>'],
    ['comment', '<!-- x -->'],
  ])('drops %s with its content', (_name, html) => {
    expect(clean(`<p>a${html}b</p>`)).toBe('<p>ab</p>');
  });

  it('keeps a lone self-closed drawing from taking the rest of the text', () => {
    expect(clean('<p><svg/>a<math />b</p>')).toBe('<p>ab</p>');
  });

  it.each(HOSTILE)('writes only the allowed tags, and the same again: %j', (html) => {
    const once = clean(html);
    expectSafe(once);
    expect(clean(once)).toBe(once);
  });

  it('keeps only web and mail addresses, adding its own rel and target', () => {
    expect(clean('<a href="HTTPS://ok.test/a b" rel="opener" target="_self" onclick="x">a</a>')).toBe(
      `<a ${LINK} href="HTTPS://ok.test/a%20b">a</a>`,
    );
    expect(clean('<a href="javascript:alert(1)">a</a><a name="n">b</a>')).toBe('ab');
    expect(clean('<a href="javascript:x" href="https://ok.test">a</a>')).toBe('a');
  });

  it('keeps only the alignment of a style', () => {
    expect(clean('<p STYLE="color: red; TEXT-ALIGN : Center !important">a</p>')).toBe('<p>a</p>');
    expect(clean('<p style="color: red; TEXT-ALIGN : Center">a</p>')).toBe('<p style="text-align: center;">a</p>');
  });

  it('writes a less-than sign that starts no tag as text', () => {
    expect(clean('x < 5 y x<5 <> <3')).toBe('x &lt; 5 y x&lt;5 &lt;&gt; &lt;3');
  });

  it('closes what a browser would close by itself', () => {
    expect(clean('<ul><li>a<li>b</ul>')).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(clean('<p>a<p>b')).toBe('<p>a</p><p>b</p>');
  });

  it.each([
    '',
    '<p></p>',
    '<p><br></p>',
    '<p> &nbsp;\u200b\n</p>',
    '<ul><li><p></p></li></ul>',
    '<hr>',
    '<script>alert(1)</script>',
    '<!-- nada -->',
  ])('gives nothing for %j, which has nothing to read', (html) => {
    expect(clean(html)).toBe('');
    expect(hasRichText(html)).toBe(false);
  });

  it('accepts no value at all', () => {
    expect([clean(null), clean(undefined)]).toEqual(['', '']);
  });

  it.each([
    ['<', 200_000],
    ['<p', 100_000],
    ['<a href="', 25_000],
    ['<ul>', 50_000],
    ['</p>', 50_000],
    ['<!--', 50_000],
    ['<script>', 25_000],
    ['<svg>', 40_000],
    ['<p a=1 ', 30_000],
    ['&#', 100_000],
    ['<a><b><p></a>', 16_000],
    ['<ul><li><p><table>', 12_000],
  ])('handles 200 KB of %j well under a second', (piece, times) => {
    const html = piece.repeat(times);
    const started = performance.now();
    const once = clean(`a${html}`);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(clean(once)).toBe(once);
  });

  it('stays the same for mixtures of broken pieces', () => {
    const pieces = [
      '<', '>', '/', '"', "'", '=', ' ', '!--', '-->', '&', '#', ';', 'a', 'p', 'h2', 'li', 'ul', 'td', 'tr',
      'table', 'svg', 'script', 'href', 'style', 'text-align:left', 'https://x.test', 'br', '\u0000', 'amp',
      '<p>', '</p>', '<a href="https://x.test">', '</a>', '<table>', '<li>', '</ul>',
    ];
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let round = 0; round < 3000; round++) {
      const html = Array.from({ length: 1 + Math.floor(random() * 25) }, () => pieces[Math.floor(random() * pieces.length)]).join('');
      const once = clean(html);
      expectSafe(once);
      expect([html, clean(once)]).toEqual([html, once]);
    }
  });
});
