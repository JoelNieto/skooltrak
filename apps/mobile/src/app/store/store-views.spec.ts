import { StoreCatalogProduct } from '@/shared';
import { nextEvent, orderDate, productBadge, trackerStep } from './store-views';
import { product } from './store-testing';

const now = new Date('2026-12-10T12:00:00Z');
const ticket = (id: string, eventAt: string): StoreCatalogProduct => product({ id, fulfillment: 'DIGITAL', eventAt });

describe('store views (STO-001-S11)', () => {
  it('@FR-STO-001.23 banners the digital product with the nearest event still ahead', () => {
    const next = ticket('week', '2026-12-17T19:00:00Z');
    expect(nextEvent([ticket('month', '2027-01-10T19:00:00Z'), next, ticket('past', '2026-12-01T19:00:00Z')], now)).toBe(next);
    expect(nextEvent([ticket('past', '2026-12-01T19:00:00Z')], now)).toBeNull();
    expect(nextEvent([product({})], now)).toBeNull();
  });

  it('@BR-STO-001.18 gives a card one badge, in the web’s priority', () => {
    const all = { eventEnded: true, soldOut: true, lowStock: true, isNew: true };
    expect(productBadge(product(all))?.label).toBe('Evento finalizado');
    expect(productBadge(product({ ...all, eventEnded: false }))?.label).toBe('Agotado');
    expect(productBadge(product({ lowStock: true, isNew: true }))?.label).toBe('Pocas unidades');
    expect(productBadge(product({ isNew: true, fulfillment: 'DIGITAL' }))?.label).toBe('Nuevo');
    expect(productBadge(product({ fulfillment: 'DIGITAL' }))?.label).toBe('Entrada digital');
    expect(productBadge(product({}))).toBeNull();
  });

  it('@FR-STO-001.19 places each status on the tracker; cancelled and digital orders have none', () => {
    const step = (status: Parameters<typeof trackerStep>[0]['status']) => trackerStep({ status, deliveryMethod: 'PICKUP' });
    expect((['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED', 'CANCELLED'] as const).map(step)).toEqual([
      0, 0, 1, 2, 3, null,
    ]);
    expect(trackerStep({ status: 'DELIVERED', deliveryMethod: 'DIGITAL' })).toBeNull();
  });

  it('writes when an order was placed', () => {
    expect(orderDate(new Date(2026, 0, 8, 15, 5).toISOString())).toMatch(/8 ene.*3:05/);
  });
});
