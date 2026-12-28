import {
  articlesText,
  buyerPaymentText,
  canPayOrder,
  isChargedToAccount,
  isSoldOut,
  itemLineText,
  labelForText,
  managerPaymentText,
  matchesProductFilter,
  orderNumberLabel,
  PAYMENT_STATUS_LABEL,
  stockLevel,
  ticketRefundText,
} from './store-format';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

/** STO-001-S04: how orders read on the board and in Mis pedidos. */
describe('store-format orders (STO-001-S04)', () => {
  it('writes the number as T- and 4 digits, and 5 past 9999', () => {
    expect(orderNumberLabel(7)).toBe('T-0007');
    expect(orderNumberLabel(9999)).toBe('T-9999');
    expect(orderNumberLabel(12345)).toBe('T-12345');
  });

  it('reads the payment statuses in Spanish', () => {
    expect(Object.values(PAYMENT_STATUS_LABEL)).toEqual(['Pendiente', 'Pagado', 'Fallido', 'Reembolsado']);
  });

  it('pluralises articles and says how long ago', () => {
    expect(articlesText(1)).toBe('1 artículo');
    expect(articlesText(3)).toBe('3 artículos');
    const now = new Date('2026-12-10T15:00:00Z');
    expect(es.ago('2026-12-10T14:59:40Z', now)).toBe('hace un momento');
    expect(es.ago('2026-12-10T14:30:00Z', now)).toBe('hace 30 min');
    expect(es.ago('2026-12-10T13:00:00Z', now)).toBe('hace 2 h');
    expect(es.ago('2026-12-07T15:00:00Z', now)).toBe('hace 3 días');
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

/** STO-001-S16: the buyer's wording for payment and the *En curso* / *Nuevo* groups. */
describe('store-format buyer orders (STO-001-S16)', () => {
  const o = (over: Record<string, unknown>) =>
    ({ status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'CARD', ...over }) as never;

  it('words a family-account order as its charge until it is paid (STO-001-S09)', () => {
    const family = (over: Record<string, unknown> = {}) => o({ paymentMethod: 'FAMILY_ACCOUNT', ...over });
    expect(buyerPaymentText(family())).toBe('Cargado a tu cuenta familiar');
    expect(buyerPaymentText(family({ paymentStatus: 'PAID' }))).toBe('Pagado');
    expect(buyerPaymentText(family({ status: 'CANCELLED' }))).toBe('Sin cobro');
    expect(isChargedToAccount(family())).toBe(true);
    expect(isChargedToAccount(family({ paymentStatus: 'PAID' }))).toBe(false);
    expect(isChargedToAccount(o({}))).toBe(false);
    // Never Pagar: the family pays it in Estado de cuenta.
    expect(canPayOrder(family())).toBe(false);
    expect(managerPaymentText(family())).toBe('Cargo pendiente en cuenta familiar');
    expect(managerPaymentText(family({ paymentStatus: 'PAID' }))).toBe('Pagado');
    expect(managerPaymentText(o({}))).toBe('Pendiente');
  });

  it('offers Pagar only to an unpaid card order that is neither cancelled nor delivered', () => {
    expect(canPayOrder(o({}))).toBe(true);
    expect(canPayOrder(o({ paymentStatus: 'FAILED', status: 'PROCESSING' }))).toBe(true);
    expect(canPayOrder(o({ paymentStatus: 'PAID' }))).toBe(false);
    expect(canPayOrder(o({ paymentMethod: 'COUNTER' }))).toBe(false);
    expect(canPayOrder(o({ status: 'CANCELLED' }))).toBe(false);
    expect(canPayOrder(o({ status: 'DELIVERED' }))).toBe(false);
  });
});

/** STO-001-S18: the lines of the printed list and label. */
describe('store-format printing (STO-001-S18)', () => {
  it('writes an article as quantity × product (size)', () => {
    expect(itemLineText({ quantity: 2, productName: 'Polo E2E', variantLabel: 'M' })).toBe('2 × Polo E2E (M)');
    expect(itemLineText({ quantity: 1, productName: 'Gorra', variantLabel: null })).toBe('1 × Gorra');
  });

  it('says who the label is for: the child, an own purchase, or the buyer of a pre-S08 order', () => {
    const buyer = { name: 'Ángela Pérez' };
    expect(labelForText({ studentName: 'Beto', classGroupName: '7°A E2E', buyer })).toBe('Para Beto · 7°A E2E');
    expect(labelForText({ studentName: 'Beto', buyer })).toBe('Para Beto');
    expect(labelForText({ forSelf: true, buyer })).toBe('Para sí · Ángela Pérez');
    expect(labelForText({ forSelf: false, buyer })).toBe('Ángela Pérez');
  });
});

/** STO-001-S20 BR .10: the refund line of cancelling a ticket order. */
describe('ticketRefundText (STO-001-S20)', () => {
  const base = { total: 10, currencyCode: 'USD' };
  it('card, paid: the total goes back to the card', () => {
    expect(ticketRefundText({ ...base, paymentMethod: 'CARD', paymentStatus: 'PAID' }, es)).toBe(`Devolvemos ${es.money(10, 'USD')} a la tarjeta.`);
  });
  it('family account, unpaid charge: it is removed', () => {
    expect(ticketRefundText({ ...base, paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PENDING', chargePaidAmount: 0 }, es)).toBe(
      'Quitamos el cargo de la cuenta familiar.',
    );
  });
  it('family account, paid in full or in part: what was paid becomes saldo a favor', () => {
    expect(ticketRefundText({ ...base, paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PAID', chargePaidAmount: 10 }, es)).toBe(
      `${es.money(10, 'USD')} quedan como saldo a favor en la cuenta familiar.`,
    );
    expect(ticketRefundText({ ...base, paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PENDING', chargePaidAmount: 4 }, es)).toBe(
      `${es.money(4, 'USD')} quedan como saldo a favor en la cuenta familiar.`,
    );
  });
});
