import { Modal, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StoreBoardOrder, StoreOrderStage } from '../store-api.service';
import StoreOrdersBoard from './store-orders-board';

/** STO-001-S04 FR .10: the orders board, its four columns, search and side panel. */
describe('StoreOrdersBoard (STO-001-S04)', () => {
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
  const card = (n: number, name: string, extra: Partial<StoreBoardOrder> = {}): StoreBoardOrder => ({
    id: `o${n}`,
    number: n,
    numberLabel: `T-000${n}`,
    buyer: { id: 'u1', name },
    child: null,
    classGroupName: null,
    deliveryMethod: 'PICKUP',
    forSelf: false,
    itemCount: 2,
    total: 25,
    status: 'PENDING',
    paymentStatus: 'PENDING',
    createdAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
    readyAt: null,
    deliveredAt: null,
    ...extra,
  });
  const settings = { schoolId: 's1', schoolName: 'Colegio E2E', slug: 'colegio-e2e', status: 'OPEN' };
  let http: HttpTestingController;
  let groupNames: string[] = [];

  async function render(
    pages: Partial<Record<StoreOrderStage, { items: StoreBoardOrder[]; total: number }>> = {},
    groups: string[] = ['7°A E2E'],
  ) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Modal, useValue: { open: vi.fn() } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreOrdersBoard);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/manage/schools/s1/settings').flush(settings);
    groupNames = groups;
    await flushColumns(fixture, pages);
    return fixture;
  }

  async function flushColumns(
    fixture: ReturnType<typeof TestBed.createComponent<StoreOrdersBoard>>,
    pages: Partial<Record<StoreOrderStage, { items: StoreBoardOrder[]; total: number }>>,
    q?: string,
  ) {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      http.match('/api/v1/store/admin/orders/groups?schoolId=s1').forEach((r) => r.flush(groupNames));
      http
        .match((r) => r.url === '/api/v1/store/admin/orders' && (q === undefined || r.params.get('q') === q))
        .forEach((r) => {
          const page = pages[r.request.params.get('stage') as StoreOrderStage] ?? { items: [], total: 0 };
          r.flush({ ...page, currencyCode: 'USD' });
        });
    }
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ') ?? '';

  afterEach(() => http.verify());

  it('shows the four columns with their counts, and the cards with number, buyer, articles, total and payment', async () => {
    const fixture = await render({
      NEW: { items: [card(1, 'Ángela Pérez'), card(2, 'Bruno Díaz', { paymentStatus: 'PAID' })], total: 2 },
      READY: { items: [card(3, 'Carla Ruiz', { status: 'READY' })], total: 1 },
    });
    const el = fixture.nativeElement as HTMLElement;
    for (const title of ['Nuevos', 'Preparando', 'Listos para retirar', 'Entregados hoy']) {
      expect(text(el)).toContain(title);
    }
    const counts = Array.from(el.querySelectorAll('[data-testid="column-count"]')).map((c) => c.textContent?.trim());
    expect(counts).toEqual(['2', '0', '1', '0']);
    const first = el.querySelector('[data-testid="column-NEW"] [data-testid="order-card"]') as HTMLElement;
    expect(first.dataset['number']).toBe('T-0001');
    const content = text(first);
    expect(content).toContain('Ángela Pérez');
    expect(content).toContain('2 artículos');
    expect(content).toContain('25.00');
    expect(content).toContain('hace 2 h');
    expect(content).toContain('Pendiente');
    expect(text(el.querySelector('[data-testid="column-NEW"]') as HTMLElement)).toContain('Pagado');
  });

  it('shows the tab bar with Pedidos, Productos and Configuración', async () => {
    const el = (await render()).nativeElement as HTMLElement;
    for (const tab of ['Pedidos', 'Productos', 'Configuración']) {
      expect(Array.from(el.querySelectorAll('[role="tab"]')).some((t) => t.textContent?.trim() === tab)).toBe(true);
    }
  });

  it('searching asks every column for q after a pause', async () => {
    const fixture = await render({ NEW: { items: [card(1, 'Ángela Pérez')], total: 1 } });
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('[data-testid="orders-search"]') as HTMLInputElement;
    input.value = '0002';
    input.dispatchEvent(new Event('input'));
    http.expectNone((r) => r.params.get('q') === '0002');
    await new Promise((resolve) => setTimeout(resolve, 350));
    await flushColumns(fixture, { NEW: { items: [card(2, 'Bruno Díaz')], total: 1 } }, '0002');
    expect(text(el.querySelector('[data-testid="column-NEW"]') as HTMLElement)).toContain('T-0002');
    expect(text(el.querySelector('[data-testid="column-NEW"]') as HTMLElement)).not.toContain('T-0001');
  });

  it('a card shows the child, the group and how it is delivered; own purchase and old orders read apart (S17)', async () => {
    const ana = { id: 's1', firstName: 'Ana', lastName: 'Pérez' };
    const fixture = await render({
      NEW: {
        items: [
          card(1, 'Paula', { child: ana, classGroupName: '7°A E2E', deliveryMethod: 'CLASSROOM' }),
          card(2, 'Paula', { child: { ...ana, firstName: 'Beto' }, classGroupName: '7°A E2E' }),
          card(3, 'Tomás', { forSelf: true }),
          card(4, 'Paula'),
        ],
        total: 4,
      },
    });
    const el = fixture.nativeElement as HTMLElement;
    const cards = Array.from(el.querySelectorAll('[data-testid="column-NEW"] [data-testid="order-card"]')).map((c) =>
      Array.from(c.querySelectorAll('[data-testid="card-for"] > span'))
        .map((s) => s.textContent?.trim())
        .join(' | '),
    );
    expect(cards).toEqual(['Ana Pérez | 7°A E2E | En su salón', 'Beto Pérez | 7°A E2E | Retiro', 'Para sí', '—']);
  });

  it('filtering by delivery and group asks every column with those params, and shows the chips', async () => {
    const fixture = await render({ NEW: { items: [card(1, 'Paula')], total: 1 } });
    const el = fixture.nativeElement as HTMLElement;
    const instance = fixture.componentInstance as unknown as {
      query: { filters: { entrega: { set(v: string): void }; grupo: { set(v: string): void } } };
    };
    instance.query.filters.entrega.set('CLASSROOM');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    const sent = http.match((r) => r.url === '/api/v1/store/admin/orders');
    expect(sent.map((r) => r.request.params.get('stage')).sort()).toEqual(['DELIVERED_TODAY', 'NEW', 'PREPARING', 'READY']);
    expect(sent.every((r) => r.request.params.get('delivery') === 'CLASSROOM')).toBe(true);
    sent.forEach((r) => r.flush({ items: [], total: 0, currencyCode: 'USD' }));
    instance.query.filters.grupo.set('7°A E2E');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    const again = http.match((r) => r.url === '/api/v1/store/admin/orders');
    expect(again.every((r) => r.request.params.get('group') === '7°A E2E' && r.request.params.get('delivery') === 'CLASSROOM')).toBe(true);
    again.forEach((r) => r.flush({ items: [], total: 0, currencyCode: 'USD' }));
    fixture.detectChanges();
    expect(text(el)).toContain('Entrega: En el salón');
    expect(text(el)).toContain('Grupo: 7°A E2E');
  });

  it('S20: Entrega "Digital" renames the last column "Entradas vigentes" and asks the API for DIGITAL', async () => {
    const fixture = await render({ NEW: { items: [card(1, 'Paula')], total: 1 } });
    const el = fixture.nativeElement as HTMLElement;
    const instance = fixture.componentInstance as unknown as { query: { filters: { entrega: { set(v: string): void } } } };
    expect(text(el)).toContain('Entregados hoy');
    instance.query.filters.entrega.set('DIGITAL');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    const sent = http.match((r) => r.url === '/api/v1/store/admin/orders');
    expect(sent.every((r) => r.request.params.get('delivery') === 'DIGITAL')).toBe(true);
    sent.forEach((r) => r.flush({ items: [], total: 0, currencyCode: 'USD' }));
    fixture.detectChanges();
    expect(text(el)).toContain('Entradas vigentes');
    expect(text(el)).not.toContain('Entregados hoy');
    expect(text(el)).toContain('Entrega: Digital');
  });

  it('Imprimir entregas en salones links to the print page with the group, not the delivery filter (S18)', async () => {
    const fixture = await render({ NEW: { items: [card(1, 'Paula')], total: 1 } });
    const el = fixture.nativeElement as HTMLElement;
    const link = () => el.querySelector('[data-testid="print-classroom-list"]') as HTMLAnchorElement;
    expect(link().textContent).toContain('Imprimir entregas en salones');
    expect(link().getAttribute('href')).toBe('/store/manage/s1/pedidos/imprimir');
    const instance = fixture.componentInstance as unknown as {
      query: { filters: { entrega: { set(v: string): void }; grupo: { set(v: string): void } } };
    };
    instance.query.filters.entrega.set('PICKUP');
    instance.query.filters.grupo.set('7°A E2E');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    http.match((r) => r.url === '/api/v1/store/admin/orders').forEach((r) => r.flush({ items: [], total: 0, currencyCode: 'USD' }));
    fixture.detectChanges();
    expect(link().getAttribute('href')).toBe('/store/manage/s1/pedidos/imprimir?grupo=7%C2%B0A%20E2E');
  });

  it('Ver más loads the next 50 of that column', async () => {
    const items = Array.from({ length: 50 }, (_, i) => card(i + 1, 'Ángela Pérez'));
    const fixture = await render({ NEW: { items, total: 52 } });
    const el = fixture.nativeElement as HTMLElement;
    const column = el.querySelector('[data-testid="column-NEW"]') as HTMLElement;
    const more = Array.from(column.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Ver más');
    more!.click();
    const req = http.expectOne((r) => r.url === '/api/v1/store/admin/orders' && r.params.get('skip') === '50');
    expect(req.request.params.get('stage')).toBe('NEW');
    req.flush({ items: [card(51, 'Bruno Díaz'), card(52, 'Bruno Díaz')], total: 52, currencyCode: 'USD' });
    fixture.detectChanges();
    expect(column.querySelectorAll('[data-testid="order-card"]')).toHaveLength(52);
    expect(Array.from(column.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Ver más')).toBe(false);
  });

  it('a card opens the panel for that order', async () => {
    const fixture = await render({ NEW: { items: [card(1, 'Ángela Pérez')], total: 1 } });
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="order-card"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    http.expectOne('/api/v1/store/orders/o1').flush({ id: 'o1', numberLabel: 'T-0001', status: 'PENDING', items: [] });
  });

  it('says so when the school is not the caller’s (403)', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Modal, useValue: { open: vi.fn() } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreOrdersBoard);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/manage/schools/s1/settings').flush({}, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();
    fixture.detectChanges();
    http.match((r) => r.url.startsWith('/api/v1/store/admin/orders'));
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="store-denied"]')).not.toBeNull();
  });
});
