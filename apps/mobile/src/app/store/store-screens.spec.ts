import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Connectivity } from '../core/connectivity';
import { MySchools } from '../core/my-schools';
import { StoreBar } from './store-bar';
import { STORE_SEARCH_DEBOUNCE_MS, StoreHome } from './store-home';
import { StoreOrderPage } from './store-order';
import { StoreOrders } from './store-orders';
import { StoreProductPage } from './store-product';
import { order, product, settle, storeBySlug } from './store-testing';

const PUBLIC = '/api/v1/store/public';
const BY_SLUG = `${PUBLIC}/schools/by-slug/colegio-e2e`;

describe('Store screens (STO-001-S11)', () => {
  let http: HttpTestingController;
  const offline = signal(false);

  async function render<T>(screen: Type<T>, inputs: Record<string, string>): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [screen],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Connectivity, useValue: { offline } },
        { provide: MySchools, useValue: { active: signal({ organizationId: 'org-1' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const created = TestBed.createComponent(screen);
    for (const [name, value] of Object.entries(inputs)) created.componentRef.setInput(name, value);
    await settle();
    return created.nativeElement as HTMLElement;
  }

  /** Past the search's debounce. */
  const pause = async () => {
    await new Promise((resolve) => setTimeout(resolve, STORE_SEARCH_DEBOUNCE_MS + 50));
    await settle();
  };
  const flush = async (url: string, body: object | unknown[] | null) => {
    http.expectOne((r) => r.url === url).flush(body);
    await settle();
  };
  const fail = async (url: string, status: number) => {
    http.expectOne((r) => r.url === url).flush('', { status, statusText: 'Error' });
    await settle();
  };
  const byId = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  beforeEach(() => offline.set(false));
  afterEach(() => vi.restoreAllMocks());

  it('@FR-STO-001.23 goes back to Inicio from a store opened with nothing behind it', async () => {
    history.replaceState(null, '');
    const el = await render(StoreBar, { title: 'Tienda' });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    byId(el, 'store-back')?.click();
    expect(navigate).toHaveBeenCalledWith('/home');
  });

  describe('the store home', () => {
    async function home(products: unknown[], store = storeBySlug()): Promise<HTMLElement> {
      const el = await render(StoreHome, { slug: 'colegio-e2e' });
      await flush(BY_SLUG, store);
      await flush(`${PUBLIC}/categories`, [{ id: 'c1', name: 'Uniformes' }]);
      await flush(`${PUBLIC}/products`, products);
      return el;
    }

    it('@FR-STO-001.23 lists the products with their badge and banners the next event', async () => {
      const next = new Date(Date.now() + 7 * 86_400_000).toISOString();
      const el = await home([
        product({ lowStock: true, sizeRange: 'S–XL' }),
        product({ id: 'e1', name: 'Festival', fulfillment: 'DIGITAL', eventAt: next }),
      ]);
      const cards = el.querySelectorAll('[data-testid="product-card"]');
      expect(cards).toHaveLength(2);
      expect(cards[0].textContent).toContain('Pocas unidades');
      expect(cards[0].textContent).toContain('Tallas S–XL');
      expect(cards[0].getAttribute('href')).toBe('/store/colegio-e2e/products/p1');
      expect(byId(el, 'event-banner')?.textContent).toContain('Festival');
      expect(byId(el, 'my-orders-link')?.getAttribute('href')).toBe('/store/colegio-e2e/orders');
    });

    it('@FR-STO-001.23 says when there is nothing, and when nothing matches, keeping the banner’s list', async () => {
      const el = await home([]);
      expect(el.textContent).toContain('Aún no hay productos en esta tienda.');
      expect(byId(el, 'event-banner')).toBeNull();
      const search = el.querySelector('input')!;
      search.value = 'zzz';
      search.dispatchEvent(new Event('input'));
      await pause();
      const request = http.expectOne((r) => r.url === `${PUBLIC}/products`);
      expect(request.request.params.get('search')).toBe('zzz');
      request.flush([]);
      await settle();
      expect(el.textContent).toContain('No hay productos que coincidan.');
    });

    it('@FR-STO-001.23 waits for a pause in typing and keeps the products on screen meanwhile', async () => {
      const el = await home([product({})]);
      const search = el.querySelector('input')!;
      const type = async (value: string) => {
        search.value = value;
        search.dispatchEvent(new Event('input'));
        await settle();
      };
      const cards = () => [...el.querySelectorAll('[data-testid="product-card"] .name')].map((n) => n.textContent?.trim());
      await type('g');
      await type('go');
      await type('gor');
      http.expectNone((r) => r.url === `${PUBLIC}/products`);
      expect(cards()).toEqual(['Polo']);
      await pause();
      const request = http.expectOne((r) => r.url === `${PUBLIC}/products`);
      expect(request.request.params.get('search')).toBe('gor');
      // Still there while the answer is on its way: no skeleton after the first load.
      expect(cards()).toEqual(['Polo']);
      expect(el.querySelector('mob-list-skeleton')).toBeNull();
      request.flush([product({ id: 'p2', name: 'Gorra' })]);
      await settle();
      expect(cards()).toEqual(['Gorra']);
    });

    it('@FR-STO-001.20 shows the pause and subscribes to the reopening', async () => {
      const el = await home([], storeBySlug({ status: 'PAUSED', reopensAt: '2027-01-08T12:00:00Z', pauseMessage: 'Inventario' }));
      expect(byId(el, 'store-paused')?.textContent).toContain('En pausa hasta el 8 ene');
      byId(el, 'reopen-subscribe')!.click();
      const request = http.expectOne('/api/v1/store/schools/sch-1/reopen-subscription');
      expect(request.request.method).toBe('POST');
      request.flush({ subscribed: true });
      await settle();
      expect(byId(el, 'reopen-subscribed')?.textContent).toContain('Te avisaremos cuando abra');
      byId(el, 'reopen-cancel')!.click();
      const cancel = http.expectOne('/api/v1/store/schools/sch-1/reopen-subscription');
      expect(cancel.request.method).toBe('DELETE');
      cancel.flush({ subscribed: false });
      await settle();
      expect(byId(el, 'reopen-subscribe')).not.toBeNull();
    });

    it('disables the reopen notice offline', async () => {
      offline.set(true);
      const el = await home([], storeBySlug({ status: 'PAUSED' }));
      expect((byId(el, 'reopen-subscribe') as HTMLButtonElement).disabled).toBe(true);
    });

    it('@BR-STO-001.2 says a store that is off is not available', async () => {
      const el = await render(StoreHome, { slug: 'colegio-e2e' });
      await fail(BY_SLUG, 404);
      expect(byId(el, 'store-unavailable')?.textContent).toContain('Esta tienda no está disponible.');
    });
  });

  describe('a product', () => {
    async function page(body: object | null, store = storeBySlug()): Promise<HTMLElement> {
      const el = await render(StoreProductPage, { slug: 'colegio-e2e', productId: 'p1' });
      await flush(BY_SLUG, store);
      await flush(`${PUBLIC}/products/p1`, body);
      return el;
    }

    it('@FR-STO-001.15 chooses the first size with stock, notes what is left and buys on the web', async () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      const el = await page(
        product({
          variants: [
            { id: 'v-s', label: 'S', stock: 0 },
            { id: 'v-m', label: 'M', stock: 3 },
          ],
        }),
      );
      expect((byId(el, 'size-S') as HTMLButtonElement).disabled).toBe(true);
      expect(byId(el, 'size-M')?.getAttribute('aria-checked')).toBe('true');
      expect(byId(el, 'stock-note')?.textContent).toContain('Quedan 3 en talla M.');
      byId(el, 'buy-web')!.click();
      expect(open).toHaveBeenCalledWith(
        expect.stringContaining('/store/colegio-e2e/product/p1?org=org-1'),
        '_blank',
        'noopener',
      );
    });

    it('disables Comprar en la web offline', async () => {
      offline.set(true);
      const el = await page(product({}));
      expect((byId(el, 'buy-web') as HTMLButtonElement).disabled).toBe(true);
    });

    it.each([
      ['sold out', product({ soldOut: true, variants: [{ id: 'v', label: 'M', stock: 0 }] }), storeBySlug()],
      ['its event ended', product({ fulfillment: 'DIGITAL', eventAt: '2020-01-01T00:00:00Z' }), storeBySlug()],
      ['the store is paused', product({}), storeBySlug({ status: 'PAUSED' })],
    ])('has no buy bar when %s', async (_, body, store) => {
      const el = await page(body, store);
      expect(byId(el, 'store-product')?.textContent).toContain('Polo');
      expect(byId(el, 'buy-web')).toBeNull();
    });

    it('@BR-STO-001.17 shows a ticket with its date and no sizes', async () => {
      const el = await page(product({ fulfillment: 'DIGITAL', eventAt: '2099-01-10T19:00:00Z' }));
      expect(byId(el, 'product-event')?.textContent).toContain('Entrada digital');
      expect(byId(el, 'sizes')).toBeNull();
    });

    it('says a product that can’t be bought is not available', async () => {
      const el = await page(null);
      expect(byId(el, 'product-unavailable')).not.toBeNull();
      expect(byId(el, 'buy-web')).toBeNull();
    });
  });

  it('@FR-STO-001.19 splits Mis pedidos into En curso and Anteriores', async () => {
    const el = await render(StoreOrders, { slug: 'colegio-e2e' });
    await flush(BY_SLUG, storeBySlug());
    await flush('/api/v1/store/orders', [order(), order({ id: 'o5', numberLabel: 'T-0005', status: 'DELIVERED' })]);
    const rows = () => [...el.querySelectorAll('[data-testid="order-row"]')].map((r) => r.textContent?.replace(/\s+/g, ' '));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('T-0004');
    expect(rows()[0]).toContain('Listo para retirar');
    expect(rows()[0]).toContain('Para Ana · Retiro en la tienda');
    expect(rows()[0]).toContain('Pagas al retirar');
    byId(el, 'tab-past')!.click();
    await settle();
    expect(rows()[0]).toContain('T-0005');
  });

  describe('an order', () => {
    async function page(body: object): Promise<HTMLElement> {
      const el = await render(StoreOrderPage, { slug: 'colegio-e2e', orderId: 'o4' });
      await flush('/api/v1/store/orders/o4', body);
      return el;
    }
    const current = (el: HTMLElement) => byId(el, 'tracker')?.querySelector('[aria-current="step"]')?.textContent?.trim();

    it.each([
      ['PENDING', 'Recibido'],
      ['CONFIRMED', 'Recibido'],
      ['PROCESSING', 'Preparando'],
      ['READY', 'Listo'],
      ['DELIVERED', 'Entregado'],
    ] as const)('@FR-STO-001.19 %s is at "%s"', async (status, step) => {
      expect(current(await page(order({ status })))).toBe(step);
    });

    it('@BR-STO-001.16 shows the pickup code the API sends, without asking for the store', async () => {
      const el = await page(order());
      expect(byId(el, 'pickup-code')?.textContent).toContain('2290');
      expect(byId(el, 'pickup-code')?.textContent).toContain('Muestra este código en la tienda');
      http.verify();
    });

    it('@BR-STO-001.16 shows no code for a classroom order', async () => {
      const el = await page(order({ deliveryMethod: 'CLASSROOM', classGroupName: '7°A', pickupCode: null }));
      expect(byId(el, 'pickup-code')).toBeNull();
      expect(byId(el, 'order-status')?.textContent).toContain('Va a su salón');
    });

    it('@FR-STO-001.19 a cancelled order says why, with no tracker', async () => {
      const el = await page(order({ status: 'CANCELLED', cancelReason: 'Talla equivocada', pickupCode: null }));
      expect(byId(el, 'tracker')).toBeNull();
      expect(byId(el, 'order-cancelled')?.textContent).toContain('Cancelado');
      expect(byId(el, 'cancel-reason')?.textContent).toContain('Talla equivocada');
    });

    it('@BR-STO-001.17 lists a ticket order’s codes, the voided ones as Anulada', async () => {
      const el = await page(
        order({
          status: 'DELIVERED',
          deliveryMethod: 'DIGITAL',
          pickupCode: null,
          items: [
            {
              id: 'i1',
              quantity: 2,
              unitPrice: '5',
              variantLabel: 'Única',
              product: { name: 'Festival', eventAt: '2099-01-10T19:00:00Z' },
              tickets: [
                { id: 't1', code: 'K7P2X9QM', voidedAt: null },
                { id: 't2', code: 'AB23CD45', voidedAt: '2026-12-01T00:00:00Z' },
              ],
            },
          ],
        }),
      );
      const codes = [...el.querySelectorAll('[data-testid="ticket-code"]')].map((c) => c.textContent?.replace(/\s+/g, ''));
      expect(codes).toEqual(['K7P2X9QM', 'AB23CD45Anulada']);
      expect(el.querySelectorAll('[data-testid="ticket-voided"]')).toHaveLength(1);
      expect(byId(el, 'tracker')).toBeNull();
    });

    it('@BR-STO-001.8 offers no retry for an order that isn’t the caller’s', async () => {
      const el = await render(StoreOrderPage, { slug: 'colegio-e2e', orderId: 'o4' });
      await fail('/api/v1/store/orders/o4', 403);
      expect(el.textContent).toContain('Pedido no encontrado.');
      expect(el.textContent).not.toContain('Reintentar');
    });
  });
});
