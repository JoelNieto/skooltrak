import {
  articlesText,
  formatMoney,
  ORDER_STATUS_LABEL,
  orderNumberLabel,
  PAYMENT_STATUS_LABEL,
  timeSince,
} from './store-format';

/** STO-001-S04: how orders read on the board and in Mis pedidos. */
describe('store-format orders (STO-001-S04)', () => {
  it('writes the number as T- and 4 digits, and 5 past 9999', () => {
    expect(orderNumberLabel(7)).toBe('T-0007');
    expect(orderNumberLabel(9999)).toBe('T-9999');
    expect(orderNumberLabel(12345)).toBe('T-12345');
  });

  it('reads statuses in Spanish, with both Nuevo statuses as Nuevo', () => {
    expect(ORDER_STATUS_LABEL.PENDING).toBe('Nuevo');
    expect(ORDER_STATUS_LABEL.CONFIRMED).toBe('Nuevo');
    expect(ORDER_STATUS_LABEL.PROCESSING).toBe('Preparando');
    expect(ORDER_STATUS_LABEL.READY).toBe('Listo para retirar');
    expect(ORDER_STATUS_LABEL.DELIVERED).toBe('Entregado');
    expect(ORDER_STATUS_LABEL.CANCELLED).toBe('Cancelado');
    expect(Object.values(PAYMENT_STATUS_LABEL)).toEqual(['Pendiente', 'Pagado', 'Fallido', 'Reembolsado']);
  });

  it('pluralises articles and says how long ago', () => {
    expect(articlesText(1)).toBe('1 artículo');
    expect(articlesText(3)).toBe('3 artículos');
    const now = new Date('2026-12-10T15:00:00Z');
    expect(timeSince('2026-12-10T14:59:40Z', now)).toBe('hace un momento');
    expect(timeSince('2026-12-10T14:30:00Z', now)).toBe('hace 30 min');
    expect(timeSince('2026-12-10T13:00:00Z', now)).toBe('hace 2 h');
    expect(timeSince('2026-12-07T15:00:00Z', now)).toBe('hace 3 d');
  });

  it("formats money in the school's currency", () => {
    expect(formatMoney(12.5, 'USD')).toContain('12.50');
  });
});
