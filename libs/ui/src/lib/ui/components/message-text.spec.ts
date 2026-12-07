import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageMention } from '@/shared';
import { MessageText } from './message-text';

@Component({
  imports: [MessageText],
  template: `<lib-message-text [body]="body()" [mentions]="mentions()" />`,
})
class Host {
  body = signal('');
  mentions = signal<MessageMention[] | undefined>(undefined);
}

function setup(body: string, mentions?: MessageMention[]) {
  TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.body.set(body);
  fixture.componentInstance.mentions.set(mentions);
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
});
