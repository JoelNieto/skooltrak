import {
  articlesText,
  formatMoney,
  isSoldOut,
  matchesProductFilter,
  ORDER_STATUS_LABEL,
  orderNumberLabel,
  PAYMENT_STATUS_LABEL,
  stockLevel,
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

/** STO-001-S05 FR .12 / BR .18: the stock words and the filters of the products table. */
describe('store-format products (STO-001-S05)', () => {
  it('says Agotado at 0, Poco inventario from 1 to 5 and nothing above', () => {
    expect([0, 1, 5, 6, 40].map(stockLevel)).toEqual(['out', 'low', 'low', 'ok', 'ok']);
  });

  it('calls a product sold out only when every size is at 0', () => {
    expect(isSoldOut([{ stock: 0 }, { stock: 0 }])).toBe(true);
    expect(isSoldOut([{ stock: 0 }, { stock: 1 }])).toBe(false);
    expect(isSoldOut([])).toBe(false);
  });

  it('filters by what a buyer can see and by sold out', () => {
    const polo = { visible: true, variants: [{ stock: 3 }] };
    const gorra = { visible: true, variants: [{ stock: 0 }] };
    const bufanda = { visible: false, variants: [{ stock: 0 }] };
    const pick = (f: Parameters<typeof matchesProductFilter>[1]) =>
      [polo, gorra, bufanda].filter((p) => matchesProductFilter(p, f));
    expect(pick('todos')).toEqual([polo, gorra, bufanda]);
    expect(pick('visibles')).toEqual([polo, gorra]);
    expect(pick('ocultos')).toEqual([bufanda]);
    expect(pick('sin-inventario')).toEqual([gorra, bufanda]);
  });
});
