import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageMention } from '@/shared';
import { MentionLink, MessageText } from './message-text';

@Component({
  imports: [MessageText],
  template: `
    @if (link(); as build) {
      <lib-message-text [body]="body()" [mentions]="mentions()" [link]="build" chipClass="tap" />
    } @else {
      <lib-message-text [body]="body()" [mentions]="mentions()" />
    }
  `,
})
class Host {
  link = signal<MentionLink | undefined>(undefined);
  body = signal('');
  mentions = signal<MessageMention[] | undefined>(undefined);
}

function setup(body: string, mentions?: MessageMention[], link?: MentionLink) {
  TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.body.set(body);
  fixture.componentInstance.mentions.set(mentions);
  fixture.componentInstance.link.set(link);
  fixture.detectChanges();
  const root = fixture.nativeElement.querySelector('lib-message-text') as HTMLElement;
  return { root, links: Array.from(root.querySelectorAll('a')) as HTMLAnchorElement[] };
}

const FULL: MessageMention = {
  key: 'MAT7-12',
  assignmentId: 'A1',
  title: 'Guía 4: fracciones',
  courseName: 'Matemáticas 7°',
};

describe('lib-message-text', () => {
  it('draws a mention with details as a chip in place of the key, keeping the surrounding text exact @FR-ACA-003.7', () => {
    const { root, links } = setup('Tengo una duda sobre mat7-12, gracias', [FULL]);
    expect(links).toHaveLength(1);
    expect(links[0].textContent?.trim()).toBe('MAT7-12 · Guía 4: fracciones');
    expect(links[0].getAttribute('aria-label')).toBe('Asignación MAT7-12, Guía 4: fracciones');
    expect(links[0].getAttribute('href')).toBe('/assignments/MAT7-12');
    expect(links[0].classList.contains('badge')).toBe(true);
    expect(root.textContent).toBe('Tengo una duda sobre MAT7-12 · Guía 4: fracciones, gracias');
  });

  it('takes the "#" into the chip, and chips every occurrence', () => {
    const { root, links } = setup('Se extiende #MAT7-12 y MAT7-12.', [FULL]);
    expect(links).toHaveLength(2);
    expect(root.textContent).toBe('Se extiende MAT7-12 · Guía 4: fracciones y MAT7-12 · Guía 4: fracciones.');
  });

  it('leaves a key without details as plain text, whitespace as written @FR-ACA-003.7', () => {
    const { root, links } = setup('Sobre  MAT7-12\n  gracias', [{ key: 'MAT7-12' }]);
    expect(links).toHaveLength(0);
    expect(root.textContent).toBe('Sobre  MAT7-12\n  gracias');
  });

  it('does not draw keys that are not in the mentions, inside a URL or glued to other letters', () => {
    const { root, links } = setup('MAT7-13 XMAT7-12 MAT7-12a https://x.test/MAT7-12', [FULL]);
    // The URL is an ordinary link (it shows without its scheme), not a chip.
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://x.test/MAT7-12']);
    expect(links[0].classList.contains('badge')).toBe(false);
    expect(root.textContent).toBe('MAT7-13 XMAT7-12 MAT7-12a x.test/MAT7-12');
  });

  it('never interprets the body as HTML', () => {
    const { root } = setup('<b>hola</b> <img src=x onerror=alert(1)> MAT7-12', [{ ...FULL, title: '<i>Guía</i>' }]);
    expect(root.querySelector('b, img, i')).toBeNull();
    expect(root.textContent).toBe('<b>hola</b> <img src=x onerror=alert(1)> MAT7-12 · <i>Guía</i>');
  });

  it('keeps the message a paragraph, so it is still found as text by role', () => {
    const { root } = setup('Hola MAT7-12', [FULL]);
    expect(root.querySelectorAll('p')).toHaveLength(1);
    expect(root.querySelector('p')?.textContent).toBe('Hola MAT7-12 · Guía 4: fracciones');
  });

  it('renders the plain body when there are no mentions at all', () => {
    expect(setup('Hola MAT7-12', undefined).root.textContent).toBe('Hola MAT7-12');
  });

  describe('formats (COM-005-S01)', () => {
    const html = (root: HTMLElement) => root.innerHTML.replace(/<!--[\s\S]*?-->/g, '').replace(/ ng-reflect-[a-z-]+="[^"]*"/g, '');

    it('draws bold and a bulleted list from the first scenario @FR-COM-005.1 @BR-COM-005.1', () => {
      const { root } = setup('**Gira al Biomuseo**, viernes 12.\nTraer:\n- Permiso firmado\n- B/. 8.00');
      expect(root.querySelector('strong')?.textContent).toBe('Gira al Biomuseo');
      expect(root.querySelector('p')?.textContent).toBe('Gira al Biomuseo, viernes 12.\nTraer:');
      const items = Array.from(root.querySelectorAll('ul > li')).map((li) => li.textContent);
      expect(items).toEqual(['Permiso firmado', 'B/. 8.00']);
      expect(root.querySelector('ul')?.classList.contains('list-disc')).toBe(true);
    });

    it('draws numbered lists from their first number @FR-COM-005.1', () => {
      const { root } = setup('3. tres\n4. cuatro');
      const list = root.querySelector('ol') as HTMLOListElement;
      expect(list.getAttribute('start')).toBe('3');
      expect(list.classList.contains('list-decimal')).toBe(true);
      expect(Array.from(list.querySelectorAll('li')).map((li) => li.textContent)).toEqual(['tres', 'cuatro']);
    });

    it('draws italic, and both together @FR-COM-005.1', () => {
      const { root } = setup('*hola* _tú_ ***todo***');
      expect(Array.from(root.querySelectorAll('em')).map((e) => e.textContent)).toEqual(['hola', 'tú', 'todo']);
      expect(root.querySelector('strong > em')?.textContent).toBe('todo');
    });

    it('shows unpaired markers and escapes as typed, hiding the backslashes @FR-COM-005.1 @BR-COM-005.1', () => {
      const { root } = setup('2 * 3 * 4\n\\*no\\* es cursiva');
      expect(root.textContent).toBe('2 * 3 * 4\n*no* es cursiva');
      expect(root.querySelector('em, strong')).toBeNull();
    });

    it('draws safe links that open in a new tab, and a bare link without its scheme @FR-COM-005.1 @BR-COM-005.1', () => {
      const { root, links } = setup('[Biomuseo](https://biomuseo.org) javascript:alert(1) https://example.com/x');
      expect(links).toHaveLength(2);
      expect(links[0].textContent).toBe('Biomuseo');
      expect(links[0].getAttribute('href')).toBe('https://biomuseo.org');
      expect(links[0].getAttribute('target')).toBe('_blank');
      expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
      expect(links[1].textContent).toBe('example.com/x');
      expect(links[1].getAttribute('href')).toBe('https://example.com/x');
      expect(root.textContent).toBe('Biomuseo javascript:alert(1) example.com/x');
    });

    it('never makes a link for other schemes @FR-COM-005.1 @BR-COM-005.1', () => {
      const { root, links } = setup('[x](javascript:alert(1)) [y](data:text/html,hi) [z](/relativo)');
      expect(links).toHaveLength(0);
      expect(root.textContent).toBe('[x](javascript:alert(1)) [y](data:text/html,hi) [z](/relativo)');
      expect(root.querySelector('[href]')).toBeNull();
    });

    it('a link inside bold is a bold link @FR-COM-005.1', () => {
      const { links } = setup('**[Biomuseo](https://biomuseo.org)**');
      expect(links[0].querySelector('strong')?.textContent).toBe('Biomuseo');
    });

    it('draws a chip inside bold text as just the chip @FR-COM-005.1', () => {
      const { root, links } = setup('**Repasen** MAT7-12 y **MAT7-12 hoy**', [FULL]);
      expect(root.querySelector('strong')?.textContent).toBe('Repasen');
      expect(links.filter((a) => a.classList.contains('badge'))).toHaveLength(2);
      expect(links[0].textContent?.trim()).toBe('MAT7-12 · Guía 4: fracciones');
      expect(links[0].querySelector('strong')).toBeNull();
      expect(root.textContent).toBe('Repasen MAT7-12 · Guía 4: fracciones y MAT7-12 · Guía 4: fracciones hoy');
    });

    it('chips inside a list item @FR-COM-005.1', () => {
      const { root, links } = setup('- Hacer MAT7-12', [FULL]);
      expect(links).toHaveLength(1);
      expect(root.querySelector('li')?.textContent).toBe('Hacer MAT7-12 · Guía 4: fracciones');
    });

    it('HTML stays text and nothing is injected @FR-COM-005.1 @BR-COM-005.1', () => {
      const { root } = setup('<b>hola</b> **x** <script>alert(1)</script> [a](https://x.org)');
      expect(root.querySelector('b, script')).toBeNull();
      expect(root.textContent).toBe('<b>hola</b> x <script>alert(1)</script> a');
      expect(html(root)).toContain('&lt;b&gt;hola&lt;/b&gt;');
    });

    it('keeps whitespace and line breaks exactly, including blank lines @FR-COM-005.1', () => {
      const { root } = setup('  a  **b**\n\n   c\t d  \n\n- uno');
      expect(root.querySelector('p')?.textContent).toBe('  a  b\n\n   c\t d  \n\n');
    });

    it('has no markup for an empty body', () => {
      expect(setup('').root.querySelector('p, ul, ol')).toBeNull();
    });
  });

  describe('link builder (ACA-003-S04)', () => {
    const MOBILE: MessageMention = { ...FULL, courseId: 'C1', studentId: 'S1' };
    const phone: MentionLink = (m) =>
      m.assignmentId && m.courseId && m.studentId ? ['/courses', m.studentId, m.courseId, 'assignments', m.assignmentId] : null;

    it('defaults to the web path by key @FR-ACA-003.7', () => {
      const { links } = setup('Ver MAT7-12', [FULL]);
      expect(links[0].getAttribute('href')).toBe('/assignments/MAT7-12');
      expect(links[0].classList.contains('tap')).toBe(false);
    });

    it('a custom builder decides where the chip goes, and chipClass reaches the chip @FR-ACA-003.7', () => {
      const { root, links } = setup('Ver #MAT7-12 hoy', [MOBILE], phone);
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute('href')).toBe('/courses/S1/C1/assignments/A1');
      expect(links[0].classList.contains('tap')).toBe(true);
      expect(links[0].classList.contains('badge')).toBe(true);
      expect(root.textContent).toBe('Ver MAT7-12 · Guía 4: fracciones hoy');
    });

    it('a builder may return a path string', () => {
      const { links } = setup('Ver MAT7-12', [FULL], (m) => `/tareas/${m.assignmentId}`);
      expect(links[0].getAttribute('href')).toBe('/tareas/A1');
    });

    it('null leaves the key as plain text, as written, with no chip @FR-ACA-003.7', () => {
      const { root, links } = setup('Ver  #mat7-12\n hoy', [FULL], () => null);
      expect(links).toHaveLength(0);
      expect(root.textContent).toBe('Ver  #mat7-12\n hoy');
    });

    it('chips only the mentions the builder has a page for', () => {
      const other = { key: 'MAT7-13', assignmentId: 'A3', title: 'Taller 5' };
      const { root, links } = setup('MAT7-12 y MAT7-13', [MOBILE, other], phone);
      expect(links).toHaveLength(1);
      expect(root.textContent).toBe('MAT7-12 · Guía 4: fracciones y MAT7-13');
    });
  });
});
