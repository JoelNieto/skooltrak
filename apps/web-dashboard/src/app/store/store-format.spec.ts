import {
  articlesText,
  deliveryText,
  digitalEventPending,
  eventText,
  isEventEnded,
  isInProgress,
  orderTicketCodes,
  buyerPaymentText,
  canPayOrder,
  isChargedToAccount,
  isNewOrder,
  isOpenOrder,
  formatMoney,
  isSoldOut,
  itemLineText,
  labelForText,
  managerPaymentText,
  matchesProductFilter,
  ORDER_STATUS_LABEL,
  orderNumberLabel,
  PAYMENT_STATUS_LABEL,
  stockLevel,
  ticketRefundText,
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

/** STO-001-S16: the buyer's wording for payment and the *En curso* / *Nuevo* groups. */
describe('store-format buyer orders (STO-001-S16)', () => {
  const o = (over: Record<string, unknown>) =>
    ({ status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'CARD', ...over }) as never;

  it('words the payment', () => {
    expect(buyerPaymentText(o({ paymentStatus: 'PAID' }))).toBe('Pagado');
    expect(buyerPaymentText(o({}))).toBe('Pago pendiente');
    expect(buyerPaymentText(o({ paymentStatus: 'FAILED' }))).toBe('Pago pendiente');
    expect(buyerPaymentText(o({ paymentMethod: 'COUNTER' }))).toBe('Pagas al retirar');
    expect(buyerPaymentText(o({ paymentStatus: 'REFUNDED', status: 'CANCELLED' }))).toBe('Reembolsado');
    expect(buyerPaymentText(o({ status: 'CANCELLED' }))).toBe('Sin cobro');
  });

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

  it('groups statuses', () => {
    expect(['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'].every((s) => isOpenOrder(s as never))).toBe(true);
    expect(isOpenOrder('DELIVERED')).toBe(false);
    expect(isOpenOrder('CANCELLED')).toBe(false);
    expect(isNewOrder('CONFIRMED')).toBe(true);
    expect(isNewOrder('PROCESSING')).toBe(false);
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

/** STO-001-S10: digital products, their event and ticket codes. */
describe('store-format digital products (STO-001-S10)', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const future = '2026-12-20T19:00:00Z';
  const past = '2026-12-10T19:00:00Z';

  it('writes the event as "Sáb 20 dic · 7:00 p. m." in a given time zone', () => {
    expect(eventText('2026-12-20T19:00:00-05:00', 'America/Panama')).toBe('Dom 20 dic · 7:00 p. m.');
    expect(eventText(null)).toBe('');
  });

  it('knows an event that has passed, only for digital products', () => {
    expect(isEventEnded({ fulfillment: 'DIGITAL', eventAt: past }, now)).toBe(true);
    expect(isEventEnded({ fulfillment: 'DIGITAL', eventAt: future }, now)).toBe(false);
    expect(isEventEnded({ fulfillment: 'PICKUP', eventAt: past }, now)).toBe(false);
  });

  const order = (eventAt: string, status = 'DELIVERED' as const) => ({
    status,
    deliveryMethod: 'DIGITAL' as const,
    items: [{ product: { eventAt } }],
  });

  it('keeps a delivered digital order En curso until its event has passed, a cancelled one never', () => {
    expect(isInProgress(order(future), now)).toBe(true);
    expect(isInProgress(order(past), now)).toBe(false);
    expect(isInProgress(order(future, 'CANCELLED' as never), now)).toBe(false);
    expect(digitalEventPending({ deliveryMethod: 'PICKUP', items: [{ product: { eventAt: future } }] }, now)).toBe(false);
  });

  it('reads Entrega as "Digital · {fecha}" and lists the codes', () => {
    expect(deliveryText({ deliveryMethod: 'DIGITAL', items: [{ product: { eventAt: future } }] })).toMatch(/^Digital · /);
    expect(
      orderTicketCodes({ items: [{ tickets: [{ code: 'K7P2X9QM' }, { code: 'AB23CD45' }] }, { tickets: [] }] }),
    ).toEqual(['K7P2X9QM', 'AB23CD45']);
  });
});

/** STO-001-S20 BR .10: the refund line of cancelling a ticket order. */
describe('ticketRefundText (STO-001-S20)', () => {
  const base = { total: 10, currencyCode: 'USD' };
  it('card, paid: the total goes back to the card', () => {
    expect(ticketRefundText({ ...base, paymentMethod: 'CARD', paymentStatus: 'PAID' })).toBe(`Devolvemos ${formatMoney(10, 'USD')} a la tarjeta.`);
  });
  it('family account, unpaid charge: it is removed', () => {
    expect(ticketRefundText({ ...base, paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PENDING', chargePaidAmount: 0 })).toBe(
      'Quitamos el cargo de la cuenta familiar.',
    );
  });
  it('family account, paid in full or in part: what was paid becomes saldo a favor', () => {
    expect(ticketRefundText({ ...base, paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PAID', chargePaidAmount: 10 })).toBe(
      `${formatMoney(10, 'USD')} quedan como saldo a favor en la cuenta familiar.`,
    );
    expect(ticketRefundText({ ...base, paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PENDING', chargePaidAmount: 4 })).toBe(
      `${formatMoney(4, 'USD')} quedan como saldo a favor en la cuenta familiar.`,
    );
  });
});
