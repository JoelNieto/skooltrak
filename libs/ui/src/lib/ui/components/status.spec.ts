import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StatusTone, UiStatus } from './status';

@Component({
  imports: [UiStatus],
  template: `
    <span uiStatus class="plain">Inactivo</span>
    <span uiStatus [tone]="tone()" class="status">Entregado</span>
  `,
})
class Host {
  tone = signal<StatusTone>('success');
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, host: fixture.componentInstance, q: (s: string) => root.querySelector(s) as HTMLElement };
}

describe('uiStatus', () => {
  it('is neutral by default, with no tone class', () => {
    const { q } = setup();
    const plain = q('.plain');
    expect(plain.classList).toContain('ui-status');
    expect([...plain.classList].filter((c) => c.startsWith('ui-status-'))).toEqual([]);
  });

  it('maps the tone to a class and follows tone changes', () => {
    const { fixture, host, q } = setup();
    const status = q('.status');
    expect(status.classList).toContain('ui-status-success');
    host.tone.set('danger');
    fixture.detectChanges();
    expect(status.classList).toContain('ui-status-danger');
    expect(status.classList).not.toContain('ui-status-success');
  });

  it('renders an aria-hidden dot before the label, so the accessible text is the label', () => {
    const { q } = setup();
    const status = q('.status');
    const dot = status.querySelector('.ui-status-dot');
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
    expect(status.firstElementChild).toBe(dot);
    expect(dot?.textContent).toBe('');
    expect(status.textContent?.trim()).toBe('Entregado');
  });
});
