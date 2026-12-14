import { TestBed } from '@angular/core/testing';
import { StoreTickets } from './store-tickets';

/** STO-001-S10 BR .17: each code under its item, text only. */
describe('StoreTickets (STO-001-S10)', () => {
  function render(items: unknown) {
    const fixture = TestBed.createComponent(StoreTickets);
    fixture.componentRef.setInput('items', items);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists one line per code: the product and the code', () => {
    const el = render([
      { id: 'i1', product: { name: 'Entrada · Festival de Navidad' }, tickets: [{ id: 't1', code: 'K7P2X9QM' }, { id: 't2', code: 'AB23CD45' }] },
      { id: 'i2', product: { name: 'Polo' }, tickets: [] },
    ]);
    const rows = Array.from(el.querySelectorAll('[data-testid="ticket-code"]')).map((r) => r.textContent?.replace(/\s+/g, ' ').trim());
    expect(rows).toEqual(['Entrada · Festival de Navidad — K7P2X9QM', 'Entrada · Festival de Navidad — AB23CD45']);
  });

  it('renders nothing for an order without codes', () => {
    expect(render([{ id: 'i1', product: { name: 'Polo' } }]).querySelector('[data-testid="ticket-codes"]')).toBeNull();
  });
});
