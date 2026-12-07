import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Avatar } from './avatar';
import { SelectorPill } from './selector-pill';

@Component({
  imports: [SelectorPill, Avatar],
  template: `
    <ui-selector-pill [label]="label()" [dot]="dot()">
      <ui-avatar uiPillAvatar name="Sofía Herrera" color="teal" [size]="32" />
    </ui-selector-pill>
  `,
})
class Host {
  label = signal('Sofía');
  dot = signal(false);
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const button = () => (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;
  return { fixture, button, host: fixture.componentInstance };
}

describe('SelectorPill', () => {
  it('is a button named by its visible label, with avatar and chevron', () => {
    const { fixture, button } = setup();
    expect(button().textContent).not.toContain('con novedades');
    expect(button().type).toBe('button');
    expect(button().getAttribute('aria-haspopup')).toBe('dialog');
    expect(button().querySelector('ui-avatar')).not.toBeNull();
    expect(button().querySelector('ui-icon')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Sofía');
  });

  it('shows a dot that is also said in words', () => {
    const { fixture, button, host } = setup();
    expect(button().querySelector('.bg-new')).toBeNull();
    host.dot.set(true);
    fixture.detectChanges();
    expect(button().querySelector('.bg-new')).not.toBeNull();
    expect(button().querySelector('.sr-only')?.textContent).toContain('con novedades');
  });
});
