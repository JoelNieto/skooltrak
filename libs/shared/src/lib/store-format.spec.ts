import {
  buyerPaymentText,
  buyerStatusText,
  deliveryText,
  digitalEventPending,
  eventText,
  formatMoney,
  isEventEnded,
  isInProgress,
  isNewOrder,
  isOpenOrder,
  lowStockNote,
  ORDER_STATUS_LABEL,
  orderForText,
  orderTicketCodes,
  storePickupText,
} from './store-format';

/** The store wording the web and the family app share (moved from the web in STO-001-S11). */
describe('store-format orders (STO-001-S04, S16)', () => {
  const o = (over: Record<string, unknown>) =>
    ({ status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'CARD', ...over }) as never;

  it('reads statuses in Spanish, with both Nuevo statuses as Nuevo', () => {
    expect(ORDER_STATUS_LABEL.PENDING).toBe('Nuevo');
    expect(ORDER_STATUS_LABEL.CONFIRMED).toBe('Nuevo');
    expect(ORDER_STATUS_LABEL.PROCESSING).toBe('Preparando');
    expect(ORDER_STATUS_LABEL.READY).toBe('Listo para retirar');
    expect(ORDER_STATUS_LABEL.DELIVERED).toBe('Entregado');
    expect(ORDER_STATUS_LABEL.CANCELLED).toBe('Cancelado');
  });

  it("formats money in the school's currency", () => {
    expect(formatMoney(12.5, 'USD')).toContain('12.50');
  });

  it('words the payment', () => {
    expect(buyerPaymentText(o({ paymentStatus: 'PAID' }))).toBe('Pagado');
    expect(buyerPaymentText(o({}))).toBe('Pago pendiente');
    expect(buyerPaymentText(o({ paymentStatus: 'FAILED' }))).toBe('Pago pendiente');
    expect(buyerPaymentText(o({ paymentMethod: 'COUNTER' }))).toBe('Pagas al retirar');
    expect(buyerPaymentText(o({ paymentStatus: 'REFUNDED', status: 'CANCELLED' }))).toBe('Reembolsado');
    expect(buyerPaymentText(o({ status: 'CANCELLED' }))).toBe('Sin cobro');
  });

  it('groups statuses', () => {
    expect(['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'].every((s) => isOpenOrder(s as never))).toBe(true);
    expect(isOpenOrder('DELIVERED')).toBe(false);
    expect(isOpenOrder('CANCELLED')).toBe(false);
    expect(isNewOrder('CONFIRMED')).toBe(true);
    expect(isNewOrder('PROCESSING')).toBe(false);
  });

  it('words who an order is for and a classroom order that is Listo', () => {
    expect(orderForText({ studentName: 'Ana' })).toBe('Para Ana');
    expect(orderForText({ forSelf: false })).toBe('—');
    expect(orderForText({ forSelf: true })).toBe('Para mí');
    expect(buyerStatusText({ status: 'READY', deliveryMethod: 'CLASSROOM' })).toBe('Va a su salón');
    expect(buyerStatusText({ status: 'READY', deliveryMethod: 'PICKUP' })).toBe('Listo para retirar');
  });
});

describe('store-format storefront (STO-001-S07, S15)', () => {
  it('notes the stock of a size only from 1 to 5 units', () => {
    expect([0, 1, 5, 6].map((n) => lowStockNote(n, 'M'))).toEqual([null, 'Quedan 1 en talla M.', 'Quedan 5 en talla M.', null]);
    expect(lowStockNote(3, 'Única', true)).toBe('Quedan 3 entradas.');
  });

  it('writes the pickup line', () => {
    expect(storePickupText({ pickupEnabled: false, pickupLocation: 'Kiosco' })).toBeNull();
    expect(storePickupText({ pickupEnabled: true })).toBe('Retiro en la escuela');
    expect(storePickupText({ pickupEnabled: true, pickupLocation: 'Kiosco', pickupHours: '7–8' })).toBe('Retiro en Kiosco · 7–8');
    expect(storePickupText({ pickupEnabled: true, pickupHours: '7–8' })).toBe('Retiro en la escuela · 7–8');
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
