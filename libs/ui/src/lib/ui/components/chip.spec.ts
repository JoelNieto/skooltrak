import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Chip, ChipCount } from './chip';

@Component({
  imports: [Chip, ChipCount],
  template: `
    <div role="group" aria-label="Filtrar">
      @for (option of options; track option) {
        <button uiChip [pressed]="chosen() === option" (click)="chosen.set(option)">
          {{ option }} <span uiChipCount>2</span>
        </button>
      }
    </div>
  `,
})
class Host {
  options = ['Todas', 'Ciencias'];
  chosen = signal('Todas');
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
  return { fixture, buttons };
}

@Component({
  imports: [Chip],
  template: `
    <div role="radiogroup" aria-label="Categoría">
      <button uiChip radio [pressed]="true">Pagos</button>
      <button uiChip radio [pressed]="false">Otros</button>
    </div>
  `,
})
class RadioHost {}

describe('uiChip radio', () => {
  it('is a radio with aria-checked, never aria-pressed', () => {
    TestBed.configureTestingModule({ imports: [RadioHost] });
    const fixture = TestBed.createComponent(RadioHost);
    fixture.detectChanges();
    const radios = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(radios.map((b) => b.getAttribute('role'))).toEqual(['radio', 'radio']);
    expect(radios.map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(radios[0].hasAttribute('aria-pressed')).toBe(false);
  });
});

describe('uiChip', () => {
  it('is a plain button, not a submit button', () => {
    const { buttons } = setup();
    expect(buttons[0].getAttribute('type')).toBe('button');
    expect(buttons[0].classList).toContain('ui-chip');
  });

  it('announces and shows which chip is pressed, and follows changes', () => {
    const { fixture, buttons } = setup();
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(buttons[0].classList).toContain('ui-chip--pressed');
    expect(buttons[1].classList).not.toContain('ui-chip--pressed');

    buttons[1].click();
    fixture.detectChanges();
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    expect(buttons[1].classList).toContain('ui-chip--pressed');
  });

  it('styles the count', () => {
    const { buttons } = setup();
    expect(buttons[0].querySelector('.ui-chip__count')?.textContent).toBe('2');
  });

  it('is medium and neutral by default', () => {
    const { buttons } = setup();
    expect(buttons[1].classList).toContain('h-10');
    expect(buttons[1].classList).toContain('px-4');
    expect(buttons[1].classList).toContain('border-line-control');
    expect(buttons[1].classList).not.toContain('ui-chip--warning');
  });

  describe('size and tone', () => {
    @Component({
      imports: [Chip],
      template: `
        <button uiChip size="sm" tone="warning" [pressed]="pressed()">Sin docente</button>
      `,
    })
    class Small {
      pressed = signal(false);
    }

    it('is compact with the warning outline, and fills like any chip once pressed', () => {
      TestBed.configureTestingModule({ imports: [Small] });
      const fixture = TestBed.createComponent(Small);
      fixture.detectChanges();
      const button = (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;
      expect(button.classList).toContain('h-8');
      expect(button.classList).toContain('px-3');
      expect(button.classList).not.toContain('h-10');
      expect(button.classList).toContain('border-warning');
      expect(button.classList).not.toContain('border-line-control');

      fixture.componentInstance.pressed.set(true);
      fixture.detectChanges();
      expect(button.classList).toContain('bg-action');
      expect(button.classList).toContain('border-action');
      expect(button.classList).toContain('text-action-content');
      expect(button.classList).not.toContain('border-warning');
    });
  });
});
