import { TestBed } from '@angular/core/testing';

import { SlotBlockText } from './slot-block-text';

describe('SlotBlockText', () => {
  function render(height: number) {
    const fixture = TestBed.createComponent(SlotBlockText);
    const inputs = { name: 'Matemáticas', meta: 'Aula 7', start: '12:00 a. m.', range: '12:00–12:30 a. m.', height };
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('offers the start alone when a low block cannot fit the range', () => {
    const el = render(44);
    expect(el.querySelector('[data-start]')?.textContent).toBe('12:00 a. m.');
    expect(el.querySelector('[data-range]')?.textContent).toBe('12:00–12:30 a. m.');
    expect(el.querySelector('[data-name]')?.classList).toContain('order-1');
    expect(el.textContent).not.toContain('Aula 7');
  });

  it('keeps the time first and the place in a 45-minute block', () => {
    const el = render(68);
    expect(el.querySelector('[data-name]')?.classList).not.toContain('order-1');
    expect(el.textContent).toContain('Aula 7');
  });

  it('always shows the whole range in a tall block', () => {
    const el = render(92);
    expect(el.querySelector('[data-start]')).toBeNull();
    expect(el.querySelector('[data-range]')?.textContent).toBe('12:00–12:30 a. m.');
  });
});
