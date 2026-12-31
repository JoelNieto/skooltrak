import { provideI18n } from '../../core/i18n/i18n';
import { Confirmation, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { StoreCategoryRow, StoreProductRow, StoreProductStats } from '../store-api.service';
import StoreProductEditorPage from './store-product-editor-page';

/** STO-001-S14 FR .13: the product editor page. */
describe('StoreProductEditorPage (STO-001-S14)', () => {
  vi.setConfig({ testTimeout: 15_000 });

  const BASE = '/api/v1/store';
  const categories: StoreCategoryRow[] = [
    { id: 'c1', schoolId: 's1', name: 'Uniformes', description: null, sortOrder: 0, active: true },
  ];
  const polo: StoreProductRow = {
    id: 'p1',
    schoolId: 's1',
    categoryId: 'c1',
    category: categories[0],
    name: 'Polo E2E',
    description: null,
    price: '12.50',
    imageUrl: null,
    hasPhoto: false,
    active: true,
    firstVisibleAt: null,
    variants: [
      { id: 'v-m', label: 'M', stock: 3, sortOrder: 0 },
      { id: 'v-l', label: 'L', stock: 0, sortOrder: 1 },
    ],
    hasOrders: true,
    fulfillment: 'PICKUP',
    eventAt: null,
    visible: true,
  };
  const stats: StoreProductStats = { totalStock: 3, soldThisYear: 7, inOpenOrders: 2, openBySize: { 'v-m': 2 } };
  const settings = { schoolId: 's1', schoolName: 'Colegio E2E', slug: 'colegio-e2e', status: 'OPEN', currencyCode: 'USD' };
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn();
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  type Fixture = ReturnType<typeof TestBed.createComponent<StoreProductEditorPage>>;

  async function render(options: { productId?: string; denied?: boolean; statsValue?: StoreProductStats } = {}) {
    TestBed.configureTestingModule({
      providers: [provideI18n(), 
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(StoreProductEditorPage);
    fixture.componentRef.setInput('schoolId', 's1');
    if (options.productId) fixture.componentRef.setInput('productId', options.productId);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    const forbidden = { status: 403, statusText: 'Forbidden' };
    const answer = (url: string, body: unknown) =>
      http.expectOne(url).flush(options.denied ? {} : body, options.denied ? forbidden : { status: 200, statusText: 'OK' });
    if (options.productId) answer(`${BASE}/admin/products?schoolId=s1`, [polo]);
    answer(`${BASE}/admin/categories?schoolId=s1`, categories);
    answer(`${BASE}/manage/schools/s1/settings`, settings);
    if (options.productId) answer(`${BASE}/admin/products/${options.productId}/stats`, options.statsValue ?? stats);
    await settle(fixture);
    return fixture;
  }

  async function settle(fixture: Fixture) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const q = (f: Fixture, id: string) => f.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const qa = (f: Fixture, id: string) =>
    Array.from(f.nativeElement.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
  const sizeRow = (f: Fixture, label: string) => qa(f, 'size-row').find((r) => r.getAttribute('data-label') === label)!;
  const inRow = (row: HTMLElement, id: string) => row.querySelector(`[data-testid="${id}"]`) as HTMLElement;
  const labels = (f: Fixture) => qa(f, 'size-row').map((r) => r.getAttribute('data-label'));
  const click = async (f: Fixture, el: HTMLElement) => {
    el.click();
    await settle(f);
  };
  const type = async (f: Fixture, el: HTMLElement, value: string) => {
    (el as HTMLInputElement).value = value;
    el.dispatchEvent(new Event('input'));
    await settle(f);
  };

  afterEach(() => {
    http.verify();
    vi.clearAllMocks();
  });

  it('loads the product with its sizes in order, and the side panel from the stats', async () => {
    const f = await render({ productId: 'p1' });
    expect((q(f, 'product-name-input') as HTMLInputElement).value).toBe('Polo E2E');
    expect(labels(f)).toEqual(['M', 'L']);
    expect(text(q(f, 'panel-total'))).toBe('3');
    expect(text(q(f, 'panel-sold'))).toBe('7');
    expect(text(q(f, 'panel-open'))).toBe('2');
  });

  it('a new product has no side panel and starts with no sizes', async () => {
    const f = await render();
    expect(q(f, 'product-panel')).toBeNull();
    expect(labels(f)).toEqual([]);
  });

  it('the uniform preset adds 4 to 16 below M, and M stays once', async () => {
    const f = await render({ productId: 'p1' });
    await click(f, q(f, 'preset-uniforme')!);
    expect(labels(f)).toEqual(['M', 'L', '4', '6', '8', '10', '12', '14', '16']);
    await click(f, q(f, 'preset-uniforme')!);
    expect(labels(f)).toHaveLength(9);
  });

  it('+ and − move the stock, show the stock word and the change, and − stops at 0', async () => {
    const f = await render({ productId: 'p1' });
    const m = sizeRow(f, 'M');
    expect(inRow(m, 'size-plus').getAttribute('aria-label')).toBe('Sumar uno a la talla M');
    expect(inRow(m, 'size-minus').getAttribute('aria-label')).toBe('Restar uno a la talla M');
    expect(inRow(m, 'size-word').textContent).toContain('Poco inventario');
    await click(f, inRow(m, 'size-plus'));
    await click(f, inRow(m, 'size-plus'));
    expect((inRow(m, 'size-stock') as HTMLInputElement).value).toBe('5');
    expect(text(inRow(m, 'size-change'))).toBe('+2');
    await click(f, inRow(m, 'size-minus'));
    expect(text(inRow(m, 'size-change'))).toBe('+1');
    const l = sizeRow(f, 'L');
    expect(inRow(l, 'size-word').textContent).toContain('Agotado');
    expect((inRow(l, 'size-minus') as HTMLButtonElement).disabled).toBe(true);
    await type(f, inRow(m, 'size-stock'), '1');
    expect(text(inRow(m, 'size-change'))).toBe('−2');
  });

  it('flags a duplicate label as you type, ignoring case and spaces, and does not save', async () => {
    const f = await render({ productId: 'p1' });
    await click(f, q(f, 'add-size')!);
    const added = qa(f, 'size-row')[2];
    await type(f, inRow(added, 'size-label'), ' m ');
    expect(text(inRow(added, 'size-error'))).toBe('Ya existe la talla m.');
    await click(f, q(f, 'save-product')!);
    http.expectNone(`${BASE}/admin/products`);
  });

  it('blocks removing a size that open orders need, with the count and the reason as the button label', async () => {
    const f = await render({ productId: 'p1' });
    const m = sizeRow(f, 'M');
    expect(text(inRow(m, 'size-open'))).toBe('2 en pedidos abiertos');
    const remove = inRow(m, 'size-remove') as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    expect(remove.getAttribute('aria-label')).toBe('No se puede quitar la talla M: 2 en pedidos abiertos');
    await click(f, inRow(sizeRow(f, 'L'), 'size-remove'));
    expect(labels(f)).toEqual(['M']);
  });

  it('the arrows reorder the sizes and the save sends the position as sortOrder', async () => {
    const f = await render({ productId: 'p1' });
    await click(f, inRow(sizeRow(f, 'L'), 'size-up'));
    expect(labels(f)).toEqual(['L', 'M']);
    expect((inRow(sizeRow(f, 'L'), 'size-up') as HTMLButtonElement).disabled).toBe(true);
    await click(f, q(f, 'save-product')!);
    const req = http.expectOne((r) => r.method === 'PATCH' && r.url === `${BASE}/admin/products`);
    expect(req.request.body.variants.map((v: { id: string; sortOrder: number }) => [v.id, v.sortOrder])).toEqual([
      ['v-l', 0],
      ['v-m', 1],
    ]);
    req.flush({});
  });

  it('saves stock as a change from the loaded stock, a new size with its stock, and returns with a toast', async () => {
    const f = await render({ productId: 'p1' });
    await click(f, inRow(sizeRow(f, 'M'), 'size-plus'));
    await click(f, inRow(sizeRow(f, 'M'), 'size-plus'));
    await click(f, q(f, 'add-size')!);
    const added = qa(f, 'size-row')[2];
    await type(f, inRow(added, 'size-label'), 'XL');
    await click(f, inRow(added, 'size-plus'));
    await click(f, q(f, 'save-product')!);
    const req = http.expectOne((r) => r.method === 'PATCH' && r.url === `${BASE}/admin/products`);
    expect(req.request.body).toMatchObject({
      id: 'p1',
      name: 'Polo E2E',
      price: 12.5,
      active: true,
      categoryId: 'c1',
      variants: [
        { id: 'v-m', label: 'M', sortOrder: 0, stockDelta: 2 },
        { id: 'v-l', label: 'L', sortOrder: 1, stockDelta: 0 },
        { label: 'XL', sortOrder: 2, stock: 1 },
      ],
    });
    expect(req.request.body.variants[0].stock).toBeUndefined();
    expect(req.request.body).not.toHaveProperty('imageUrl');
    req.flush({});
    await settle(f);
    expect(toast.showSuccess).toHaveBeenCalledWith('Producto guardado');
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's1', 'productos']);
  });

  it('creates a new product with the sizes of a preset, visible, with the school id', async () => {
    const f = await render();
    await type(f, q(f, 'product-name-input')!, 'Camiseta deportiva E2E');
    await type(f, q(f, 'product-price-input')!, '9');
    await click(f, q(f, 'preset-slml')!);
    await click(f, inRow(sizeRow(f, 'M'), 'size-plus'));
    await click(f, q(f, 'save-product')!);
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${BASE}/admin/products`);
    expect(req.request.body).toMatchObject({
      schoolId: 's1',
      name: 'Camiseta deportiva E2E',
      price: 9,
      active: true,
      variants: [
        { label: 'S', sortOrder: 0, stock: 0 },
        { label: 'M', sortOrder: 1, stock: 1 },
        { label: 'L', sortOrder: 2, stock: 0 },
        { label: 'XL', sortOrder: 3, stock: 0 },
      ],
    });
    expect(req.request.body).not.toHaveProperty('imageUrl');
    req.flush({ id: 'p-new' });
    await settle(f);
    // STO-001-S15: a new product opens on its own page so its photo can be added.
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's1', 'productos', 'p-new'], { replaceUrl: true });
  });

  describe('Producto digital (STO-001-S10)', () => {
    const check = async (f: Fixture, id: string, on: boolean) => {
      const box = q(f, id) as HTMLInputElement;
      box.checked = on;
      box.dispatchEvent(new Event('change'));
      await settle(f);
    };

    it('the switch asks for the event date, hides the size presets and leaves only Única as Entradas disponibles', async () => {
      const f = await render();
      expect(q(f, 'product-event-input')).toBeNull();
      await click(f, q(f, 'preset-slml')!);
      await check(f, 'product-digital', true);
      expect(q(f, 'product-event-input')).not.toBeNull();
      expect(q(f, 'preset-slml')).toBeNull();
      expect(q(f, 'add-size')).toBeNull();
      expect(labels(f)).toEqual(['Única']);
      expect(text(q(f, 'size-label-digital'))).toBe('Entradas disponibles');
      expect(q(f, 'size-remove')).toBeNull();
    });

    it('needs the date: saving without it says so and sends nothing', async () => {
      const f = await render();
      await type(f, q(f, 'product-name-input')!, 'Entrada E2E');
      await type(f, q(f, 'product-price-input')!, '5');
      await check(f, 'product-digital', true);
      await click(f, q(f, 'save-product')!);
      expect(f.nativeElement.textContent).toContain('Indica la fecha del evento.');
      http.expectNone(`${BASE}/admin/products`);
    });

    it('creates the product as digital with its date and the one Única size', async () => {
      const f = await render();
      await type(f, q(f, 'product-name-input')!, 'Entrada E2E');
      await type(f, q(f, 'product-price-input')!, '5');
      await check(f, 'product-digital', true);
      await type(f, q(f, 'product-event-input')!, '2026-12-20T19:00');
      await click(f, inRow(sizeRow(f, 'Única'), 'size-plus'));
      await click(f, q(f, 'save-product')!);
      const req = http.expectOne((r) => r.method === 'POST' && r.url === `${BASE}/admin/products`);
      expect(req.request.body).toMatchObject({
        fulfillment: 'DIGITAL',
        eventAt: new Date('2026-12-20T19:00').toISOString(),
        variants: [{ label: 'Única', sortOrder: 0, stock: 1 }],
      });
      req.flush({ id: 'p-new' });
    });

    it('a physical product is saved as PICKUP with no date', async () => {
      const f = await render({ productId: 'p1' });
      await click(f, q(f, 'save-product')!);
      const req = http.expectOne((r) => r.method === 'PATCH');
      expect(req.request.body).toMatchObject({ fulfillment: 'PICKUP', eventAt: null });
      req.flush({});
    });

    it('a product with orders keeps its type: the switch is off for the user, with the reason', async () => {
      const f = await render({ productId: 'p1' });
      expect((q(f, 'product-digital') as HTMLInputElement).disabled).toBe(true);
      expect(text(q(f, 'digital-locked'))).toBe('No se puede cambiar el tipo: el producto ya tiene pedidos.');
    });
  });

  it('a name is required and no request is sent without one', async () => {
    const f = await render();
    await click(f, q(f, 'preset-unica')!);
    await click(f, q(f, 'save-product')!);
    expect(f.nativeElement.textContent).toContain('Escribe el nombre del producto.');
    http.expectNone(`${BASE}/admin/products`);
  });

  it('shows the BR .20 reason from the API in a toast and stays on the page', async () => {
    const f = await render({ productId: 'p1' });
    await type(f, q(f, 'product-price-input')!, '0');
    await click(f, q(f, 'save-product')!);
    http
      .expectOne((r) => r.method === 'PATCH')
      .flush({ message: 'Pon un precio antes de mostrar el producto.' }, { status: 400, statusText: 'Bad Request' });
    await settle(f);
    expect(toast.showError).toHaveBeenCalledWith('Pon un precio antes de mostrar el producto.');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Cancelar leaves at once with no changes, and asks "¿Descartar los cambios?" with changes', async () => {
    const f = await render({ productId: 'p1' });
    await click(f, q(f, 'cancel-product')!);
    expect(confirm).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's1', 'productos']);

    navigate.mockClear();
    confirm.mockReturnValue(of(false));
    await click(f, inRow(sizeRow(f, 'M'), 'size-plus'));
    await click(f, q(f, 'cancel-product')!);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: '¿Descartar los cambios?' }));
    expect(navigate).not.toHaveBeenCalled();
    confirm.mockReturnValue(of(true));
    await click(f, q(f, 'cancel-product')!);
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's1', 'productos']);
  });

  describe('Foto (STO-001-S15)', () => {
    const PHOTO_URL = `${BASE}/admin/products/p1/photo`;
    const pick = async (f: Fixture, file: File) => {
      const input = q(f, 'photo-input') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await settle(f);
    };
    const jpg = (size = 10, type = 'image/jpeg') => new File([new Uint8Array(size)], 'polo.jpg', { type });

    it('a new product says to save first and offers no upload', async () => {
      const f = await render();
      expect(text(q(f, 'photo-save-first'))).toBe('Guarda el producto para subir una foto.');
      expect(q(f, 'photo-input')).toBeNull();
    });

    it('shows the placeholder and Subir foto with no photo, with the accepted types', async () => {
      const f = await render({ productId: 'p1' });
      expect(q(f, 'photo-placeholder')).not.toBeNull();
      expect(q(f, 'photo-remove')).toBeNull();
      expect(f.nativeElement.textContent).toContain('Subir foto');
      expect(q(f, 'photo-input')?.getAttribute('accept')).toBe('image/jpeg,image/png,image/webp');
    });

    it('uploads, shows the photo as Cambiar foto with Quitar foto, and removes it', async () => {
      const f = await render({ productId: 'p1' });
      await pick(f, jpg());
      const up = http.expectOne((r) => r.method === 'POST' && r.url === PHOTO_URL);
      expect(up.request.body.get('file').name).toBe('polo.jpg');
      expect(q(f, 'photo-spinner')).not.toBeNull();
      expect((q(f, 'photo-input') as HTMLInputElement).disabled).toBe(true);
      up.flush({ ...polo, imageUrl: 'https://r2.test/a.jpg', hasPhoto: true });
      await settle(f);
      expect(q(f, 'product-photo')?.getAttribute('src')).toBe('https://r2.test/a.jpg');
      expect(f.nativeElement.textContent).toContain('Cambiar foto');
      expect(q(f, 'photo-remove')).not.toBeNull();

      await click(f, q(f, 'photo-remove')!);
      http.expectOne((r) => r.method === 'DELETE' && r.url === PHOTO_URL).flush({ ...polo, imageUrl: null, hasPhoto: false });
      await settle(f);
      expect(q(f, 'photo-placeholder')).not.toBeNull();
      expect(q(f, 'photo-remove')).toBeNull();
    });

    it('checks type and size in the browser with the same messages, and sends nothing', async () => {
      const f = await render({ productId: 'p1' });
      await pick(f, jpg(10, 'text/plain'));
      expect(toast.showError).toHaveBeenLastCalledWith('Sube una foto JPG, PNG o WebP.');
      await pick(f, jpg(3 * 1024 * 1024));
      expect(toast.showError).toHaveBeenLastCalledWith('La foto pesa más de 2 MB.');
      http.expectNone(PHOTO_URL);
    });

    it("shows the API's message in a toast when the upload is refused", async () => {
      const f = await render({ productId: 'p1' });
      await pick(f, jpg());
      http
        .expectOne(PHOTO_URL)
        .flush({ message: 'Sube una foto JPG, PNG o WebP.' }, { status: 400, statusText: 'Bad Request' });
      await settle(f);
      expect(toast.showError).toHaveBeenLastCalledWith('Sube una foto JPG, PNG o WebP.');
      expect((q(f, 'photo-input') as HTMLInputElement).disabled).toBe(false);
    });
  });

  it('shows the no-access message on 403', async () => {
    const f = await render({ productId: 'p1', denied: true });
    expect(text(q(f, 'store-denied'))).toContain('No tienes acceso a esta tienda.');
    expect(q(f, 'product-editor')).toBeNull();
  });
});
