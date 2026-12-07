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
    expect(links).toHaveLength(0);
    expect(root.textContent).toBe('MAT7-13 XMAT7-12 MAT7-12a https://x.test/MAT7-12');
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
