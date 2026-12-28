import { Modal, Toast, UI_LANGUAGE } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { FormatLanguage } from '@/shared';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { StoreSummary } from '../store-api.service';
import StoreSummaryPage from './store-summary-page';

/** STO-001-S13 FR .9: Resumen, the tiles and the three lists of one store. */
describe('StoreSummaryPage (STO-001-S13)', () => {
  // jsdom has no modal <dialog>: a stand-in for the side panel's sheet.
  beforeAll(() => {
    const proto = HTMLDialogElement.prototype;
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  });
  vi.setConfig({ testTimeout: 15_000 });

  const SUMMARY_URL = '/api/v1/store/manage/schools/s1/summary';
  const SETTINGS_URL = '/api/v1/store/manage/schools/s1/settings';
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const summary = (extra: Partial<StoreSummary> = {}): StoreSummary => ({
    schoolId: 's1',
    schoolName: 'Colegio E2E',
    status: 'OPEN',
    currencyCode: 'USD',
    familyAccountEnabled: true,
    tiles: { toPrepare: 3, newSinceYesterday: 2, ready: 1, readyClassroom: 0, deliveredToday: 1, salesTotal: 125, salesOrders: 5, salesPaid: 3, owed: { total: 25, orders: 1 } },
    oldestOpen: [
      {
        id: 'o1',
        number: 1,
        numberLabel: 'T-0001',
        buyer: { id: 'u1', name: 'Ángela Pérez' },
        total: 25,
        status: 'PENDING',
        paymentStatus: 'PENDING',
        createdAt: daysAgo(3),
        actions: { forward: 'PROCESSING', undo: null, cancel: true },
      },
      {
        id: 'o2',
        number: 2,
        numberLabel: 'T-0002',
        buyer: { id: 'u2', name: 'Bruno Díaz' },
        total: 40,
        status: 'READY',
        paymentStatus: 'PAID',
        createdAt: daysAgo(1),
        actions: { forward: 'DELIVERED', undo: 'PROCESSING', cancel: true },
      },
    ],
    lowStock: [
      { productId: 'p2', productName: 'Gorra E2E', variantLabel: 'Única', stock: 0 },
      { productId: 'p1', productName: 'Polo E2E', variantLabel: 'M', stock: 3 },
    ],
    lowStockMore: false,
    bestSellers: [{ productId: 'p1', productName: 'Polo E2E', units: 4, amount: 100 }],
    ...extra,
  });
  const settings = { schoolId: 's1', schoolName: 'Colegio E2E', slug: 'colegio-e2e', status: 'OPEN' };
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const language = signal<FormatLanguage>('es');
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  async function render(body: StoreSummary | { status: number } = summary()) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Modal, useValue: { open: vi.fn() } },
        { provide: Toast, useValue: toast },
        { provide: UI_LANGUAGE, useValue: language },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(StoreSummaryPage);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    if ('status' in body && typeof body.status === 'number') {
      http.expectOne(SUMMARY_URL).flush({ message: 'x' }, { status: body.status, statusText: 'err' });
      http.expectOne(SETTINGS_URL).flush(body.status === 403 ? {} : settings, body.status === 403 ? { status: 403, statusText: 'Forbidden' } : { status: 200, statusText: 'OK' });
    } else {
      http.expectOne(SUMMARY_URL).flush(body);
      http.expectOne(SETTINGS_URL).flush(settings);
    }
    await settle(fixture);
    return fixture;
  }

  async function settle(fixture: ReturnType<typeof TestBed.createComponent<StoreSummaryPage>>) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const q = (f: { nativeElement: HTMLElement }, id: string) => f.nativeElement.querySelector(`[data-testid="${id}"]`);
  const qa = (f: { nativeElement: HTMLElement }, id: string) =>
    Array.from(f.nativeElement.querySelectorAll(`[data-testid="${id}"]`));

  afterEach(() => {
    language.set('es');
    http.verify();
    vi.clearAllMocks();
  });

  it('shows skeletons while it loads', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: Toast, useValue: toast }],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreSummaryPage);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(q(fixture, 'summary-loading')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[uiskeleton], .ui-skeleton').length).toBeGreaterThan(0);
    http.expectOne(SUMMARY_URL);
    http.expectOne(SETTINGS_URL);
  });

  it('shows the four tiles with their sublines, and Pedidos as the link of three of them', async () => {
    const f = await render();
    expect(text(q(f, 'tile-toPrepare'))).toContain('Por preparar');
    expect(text(q(f, 'tile-toPrepare'))).toContain('3');
    expect(text(q(f, 'tile-toPrepare'))).toContain('2 nuevos desde ayer');
    expect(text(q(f, 'tile-ready'))).toContain('Listos para retirar');
    expect(text(q(f, 'tile-ready'))).toContain('1');
    expect(text(q(f, 'tile-ready'))).not.toContain('van a salones');
    expect(text(q(f, 'tile-sales'))).toContain('Ventas del mes');
    expect(text(q(f, 'tile-sales'))).toMatch(/125\.00/);
    expect(text(q(f, 'tile-sales'))).toContain('5 pedidos · 3 pagados');
    expect(text(q(f, 'tile-deliveredToday'))).toContain('Entregados hoy');
    for (const id of ['tile-toPrepare', 'tile-ready', 'tile-deliveredToday']) {
      expect(q(f, id)?.getAttribute('href')).toBe('/store/manage/s1/pedidos');
    }
    expect(q(f, 'tile-sales')?.tagName).toBe('DIV');
  });

  it('shows Por cobrar en cuentas familiares after Ventas, linking to Finanzas (S19)', async () => {
    const f = await render();
    const tile = q(f, 'tile-owed');
    expect(text(tile)).toContain('Por cobrar en cuentas familiares');
    expect(text(tile)).toMatch(/25\.00/);
    expect(text(tile)).toContain('1 pedido');
    expect(tile?.getAttribute('href')).toBe('/financial-module/accounts');
  });

  it('has no owed tile for a manager, whose API sends null (S19)', async () => {
    const f = await render(summary({ tiles: { ...summary().tiles, owed: null } }));
    expect(q(f, 'tile-owed')).toBeNull();
  });

  it('hides the owed tile with the family account off and nothing owed (S19)', async () => {
    const f = await render(
      summary({ familyAccountEnabled: false, tiles: { ...summary().tiles, owed: { total: 0, orders: 0 } } }),
    );
    expect(q(f, 'tile-owed')).toBeNull();
  });

  it('shows the owed tile at zero while the family account is on (S19)', async () => {
    const f = await render(summary({ tiles: { ...summary().tiles, owed: { total: 0, orders: 0 } } }));
    expect(text(q(f, 'tile-owed'))).toContain('0 pedidos');
  });

  it('says how many of the Listos go to classrooms (S17)', async () => {
    const f = await render(
      summary({ tiles: { ...summary().tiles, ready: 3, readyClassroom: 2 } }),
    );
    expect(text(q(f, 'tile-ready'))).toContain('2 van a salones');
  });

  it('lists the oldest open orders with age, status word, total and the forward step', async () => {
    const f = await render();
    const rows = qa(f, 'oldest-row');
    expect(rows.map((r) => r.getAttribute('data-number'))).toEqual(['T-0001', 'T-0002']);
    expect(text(rows[0])).toContain('Ángela Pérez');
    expect(text(rows[0])).toContain('hace 3 días');
    expect(text(rows[0])).toContain('Nuevo');
    expect(text(rows[0])).toMatch(/25\.00/);
    expect(text(rows[0].querySelector('[data-testid="row-forward"]'))).toBe('Empezar a preparar');
    expect(text(rows[1].querySelector('[data-testid="row-forward"]'))).toBe('Marcar entregado');
    expect(text(q(f, 'see-all-orders'))).toBe('Ver todos');
  });

  it('moves an order on from its row and reloads the summary', async () => {
    const f = await render();
    (qa(f, 'row-forward')[0] as HTMLButtonElement).click();
    const patch = http.expectOne('/api/v1/store/admin/orders/status');
    expect(patch.request.body).toEqual({ orderId: 'o1', status: 'PROCESSING' });
    patch.flush({});
    await settle(f);
    const next = summary({ oldestOpen: [{ ...summary().oldestOpen[0], status: 'PROCESSING', actions: { forward: 'READY', undo: 'PENDING', cancel: true } }] });
    http.expectOne(SUMMARY_URL).flush(next);
    await settle(f);
    expect(text(q(f, 'row-status'))).toBe('Preparando');
    expect(text(q(f, 'row-forward'))).toBe('Marcar listo');
  });

  it('tells the manager when a step is refused and reloads', async () => {
    const f = await render();
    (qa(f, 'row-forward')[0] as HTMLButtonElement).click();
    http
      .expectOne('/api/v1/store/admin/orders/status')
      .flush({ message: 'Cambio de estado no permitido.' }, { status: 409, statusText: 'Conflict' });
    await settle(f);
    expect(toast.showError).toHaveBeenCalledWith('Cambio de estado no permitido.');
    http.expectOne(SUMMARY_URL).flush(summary());
    await settle(f);
  });

  it('opens the order panel from the number', async () => {
    const f = await render();
    (qa(f, 'open-order')[1] as HTMLButtonElement).click();
    await settle(f);
    http.expectOne('/api/v1/store/orders/o2').flush({ id: 'o2', numberLabel: 'T-0002', status: 'READY', paymentStatus: 'PAID', items: [], actions: null });
    await settle(f);
    expect(f.nativeElement.querySelector('[data-testid="order-panel"]')).not.toBeNull();
  });

  it('lists the sizes running out with the units in words and a status word', async () => {
    const f = await render();
    const rows = qa(f, 'low-row');
    expect(rows.map((r) => text(r))).toEqual([
      'Gorra E2E · Única Agotado Agotado',
      'Polo E2E · M Quedan 3 Poco inventario',
    ]);
    expect(q(f, 'see-products')).toBeNull();
  });

  it('offers Ver productos when more sizes are running low', async () => {
    const f = await render(summary({ lowStockMore: true }));
    expect(q(f, 'see-products')?.getAttribute('href')).toBe('/store/manage/s1/productos');
  });

  it('lists the best sellers with units and amount', async () => {
    const f = await render();
    expect(text(q(f, 'best-row'))).toBe('Polo E2E 4 unidades $100.00');
  });

  it('writes how long ago each order came in the language of the moment, without a new component @FR-LOC-001.7', async () => {
    const f = await render();
    const page = () => text(f.nativeElement);
    expect(page()).toContain('hace 3 días');
    expect(page()).toContain('hace 1 día');

    language.set('en');
    await settle(f);
    expect(page()).toContain('3 days ago');
    expect(page()).toContain('1 day ago');
    expect(page()).not.toContain('hace');

    language.set('es');
    await settle(f);
    expect(page()).toContain('hace 3 días');
  });

  it('shows the three empty messages', async () => {
    const f = await render(summary({ oldestOpen: [], lowStock: [], bestSellers: [] }));
    expect(text(q(f, 'oldest-empty'))).toBe('No hay pedidos pendientes.');
    expect(text(q(f, 'low-empty'))).toBe('Todo el inventario está bien.');
    expect(text(q(f, 'best-empty'))).toBe('Aún no hay ventas este mes.');
  });

  it('shows the Borrador banner for a draft store only', async () => {
    const draft = await render(summary({ status: 'DRAFT' }));
    expect(text(q(draft, 'store-draft'))).toContain('Borrador');
    TestBed.resetTestingModule();
    const open = await render();
    expect(q(open, 'store-draft')).toBeNull();
  });

  it('shows "No tienes acceso a esta tienda." on a 403', async () => {
    const f = await render({ status: 403 });
    expect(text(q(f, 'store-denied'))).toContain('No tienes acceso a esta tienda.');
    expect(q(f, 'summary-tiles')).toBeNull();
  });

  it('goes to the entry (the "abre la tienda" empty state) when the store is off', async () => {
    await render({ status: 409 });
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's1'], { replaceUrl: true });
  });

  it('offers a retry when the summary fails', async () => {
    const f = await render({ status: 500 });
    expect(q(f, 'summary-error')).not.toBeNull();
  });
});
