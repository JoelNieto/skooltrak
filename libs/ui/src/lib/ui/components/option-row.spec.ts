import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OptionGroup, OptionMode, OptionRow } from './option-row';

@Component({
  imports: [OptionRow, OptionGroup],
  template: `
    <div uiOptionGroup aria-label="Hijo">
      @for (row of rows; track row) {
        <ui-option-row
          [title]="row"
          [subtitle]="'4.° B'"
          [mode]="mode()"
          [selected]="chosen() === row"
          [disabled]="row === 'Carla'"
          (click)="chosen.set(row)"
        >
          <span uiOptionTrail>3</span>
        </ui-option-row>
      }
    </div>
  `,
})
class Host {
  rows = ['Ana', 'Beto', 'Carla', 'Dani'];
  mode = signal<OptionMode>('check');
  chosen = signal('Ana');
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const radios = () => [...el.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
  return { fixture, el, radios, host: fixture.componentInstance };
}

describe('OptionRow', () => {
  it('is a radiogroup of radios, never aria-pressed', () => {
    const { el, radios } = setup();
    expect(el.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe('Hijo');
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false']);
    expect(el.querySelector('[aria-pressed]')).toBeNull();
  });

  it('reads title, subtitle and the trailing slot inside one button', () => {
    const { radios } = setup();
    expect(radios()[0].textContent).toContain('Ana');
    expect(radios()[0].textContent).toContain('4.° B');
    expect(radios()[0].textContent).toContain('3');
    expect(radios()[0].className).toContain('min-h-15');
  });

  it('check mode shows a check and a tint on the chosen row only', () => {
    const { radios } = setup();
    expect(radios()[0].querySelector('ui-icon')).not.toBeNull();
    expect(radios()[0].classList).toContain('bg-action-subtle');
    expect(radios()[1].querySelector('ui-icon')).toBeNull();
    expect(radios()[1].classList).not.toContain('bg-action-subtle');
  });

  it('radio mode fills the radio and does not tint', () => {
    const { fixture, radios, host } = setup();
    host.mode.set('radio');
    fixture.detectChanges();
    expect(radios()[0].querySelector('ui-icon')).toBeNull();
    expect(radios()[0].querySelector('.bg-action')).not.toBeNull();
    expect(radios()[1].querySelector('.bg-action')).toBeNull();
    expect(radios()[0].classList).not.toContain('bg-action-subtle');
  });

  it('a click anywhere on the row chooses it; a disabled row does not', () => {
    const { fixture, radios, host } = setup();
    radios()[1].click();
    expect(host.chosen()).toBe('Beto');
    radios()[2].click();
    fixture.detectChanges();
    expect(radios()[2].disabled).toBe(true);
    expect(host.chosen()).toBe('Beto');
  });

  it('arrow keys move to the next enabled row and choose it, wrapping', () => {
    const { fixture, radios, host } = setup();
    radios()[1].focus();
    radios()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(host.chosen()).toBe('Dani');
    expect(document.activeElement).toBe(radios()[3]);
    radios()[3].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(host.chosen()).toBe('Ana');
    radios()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(host.chosen()).toBe('Dani');
  });

  it('with selectOnArrow off, arrows only move focus', () => {
    TestBed.resetTestingModule();
    @Component({
      imports: [OptionRow, OptionGroup],
      template: `
        <div uiOptionGroup [selectOnArrow]="false" aria-label="Hijo">
          <ui-option-row title="Ana" label="Ana, 4.° B" (click)="clicks = clicks + 1" />
          <ui-option-row title="Beto" (click)="clicks = clicks + 1" />
        </div>
      `,
    })
    class NoSelect {
      clicks = 0;
    }
    TestBed.configureTestingModule({ imports: [NoSelect] });
    const fixture = TestBed.createComponent(NoSelect);
    fixture.detectChanges();
    const radios = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
    expect(radios[0].getAttribute('aria-label')).toBe('Ana, 4.° B');
    expect(radios[1].hasAttribute('aria-label')).toBe(false);
    radios[0].focus();
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(radios[1]);
    expect(fixture.componentInstance.clicks).toBe(0);
  });
});
