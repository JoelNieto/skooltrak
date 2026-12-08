import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StepDisclosure, StepState } from './step-disclosure';

@Component({
  imports: [StepDisclosure],
  template: `
    <ui-step-disclosure
      [number]="2"
      title="¿A quién?"
      [state]="state()"
      summary="Tomás Rivas"
      (toggled)="toggles = toggles + 1"
    >
      <button id="inside">Elegir</button>
    </ui-step-disclosure>
  `,
})
class Host {
  state = signal<StepState>('open');
  toggles = 0;
}

function setup(state: StepState = 'open') {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.state.set(state);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const header = () => el.querySelector('button[aria-controls]') as HTMLButtonElement;
  const panel = () => el.querySelector('[role="region"]') as HTMLElement;
  const set = (s: StepState) => {
    fixture.componentInstance.state.set(s);
    fixture.detectChanges();
  };
  return { fixture, host: fixture.componentInstance, el, header, panel, set };
}

describe('StepDisclosure', () => {
  it('open: a header button with aria-expanded and aria-controls, the number, the title and the content', () => {
    const { header, panel } = setup('open');
    expect(header().getAttribute('aria-expanded')).toBe('true');
    expect(header().getAttribute('aria-controls')).toBe(panel().id);
    expect(panel().getAttribute('aria-labelledby')).toBe(header().id);
    expect(header().textContent).toContain('2');
    expect(header().textContent).toContain('¿A quién?');
    expect(panel().hidden).toBe(false);
    expect(header().hasAttribute('aria-label')).toBe(false);
  });

  it('done: folded, a summary and Cambiar, named by title and summary', () => {
    const { header, panel } = setup('done');
    expect(header().getAttribute('aria-expanded')).toBe('false');
    expect(panel().hidden).toBe(true);
    expect(header().textContent).toContain('Tomás Rivas');
    expect(header().textContent).toContain('Cambiar');
    expect(header().getAttribute('aria-label')).toBe('¿A quién?: Tomás Rivas. Cambiar');
  });

  it('pending: folded, no summary, still pressable', () => {
    const { header, panel, host } = setup('pending');
    expect(header().getAttribute('aria-expanded')).toBe('false');
    expect(header().textContent).not.toContain('Tomás Rivas');
    expect(header().textContent).not.toContain('Cambiar');
    expect(panel().hidden).toBe(true);
    header().click();
    expect(host.toggles).toBe(1);
  });

  it('disabled: not pressable, not focusable', () => {
    const { header, host } = setup('disabled');
    expect(header().disabled).toBe(true);
    header().click();
    expect(host.toggles).toBe(0);
  });

  it('emits toggled and leaves the state to the owner; keeps the content in the DOM while folded', () => {
    const { header, host, el, set } = setup('done');
    header().click();
    expect(host.toggles).toBe(1);
    expect(header().getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('#inside')).not.toBeNull();
    set('open');
    expect(header().getAttribute('aria-expanded')).toBe('true');
  });
});
