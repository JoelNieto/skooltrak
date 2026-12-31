import { provideI18n } from '../../core/i18n/i18n';
import { Confirmation, Modal, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import Auth from '../../auth/auth';
import { StoreCategoryRow, StoreProductRow } from '../store-api.service';
import StoreProductsPage from './store-products-page';

/** STO-001-S05 FR .12: the products table of one store, grouped by category. */
describe('StoreProductsPage (STO-001-S05)', () => {
  // jsdom has no modal <dialog>: a stand-in for the categories sheet.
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

  const BASE = '/api/v1/store';
  const category = (id: string, name: string, sortOrder: number, active = true): StoreCategoryRow => ({
    id,
    schoolId: 's1',
    name,
    description: null,
    sortOrder,
    active,
  });
  const categories = [category('c1', 'Uniformes', 0), category('c2', 'Útiles', 1), category('c3', 'Oculta', 2, false)];
  const product = (over: Partial<StoreProductRow> & Pick<StoreProductRow, 'id' | 'name'>): StoreProductRow => ({
    schoolId: 's1',
    categoryId: null,
    category: null,
    description: null,
    price: 10,
    imageUrl: null,
    hasPhoto: false,
    active: true,
    firstVisibleAt: null,
    variants: [{ id: `${over.id}-v`, label: 'U', stock: 20, sortOrder: 0 }],
    hasOrders: false,
    fulfillment: 'PICKUP',
    eventAt: null,
    visible: true,
    ...over,
  });
  const products: StoreProductRow[] = [
    product({
      id: 'p1',
      name: 'Polo E2E',
      categoryId: 'c1',
      price: '12.50',
      hasOrders: true,
      variants: [
        { id: 'p1-m', label: 'M', stock: 3, sortOrder: 0 },
        { id: 'p1-l', label: 'L', stock: 12, sortOrder: 1 },
      ],
    }),
    product({
      id: 'p2',
      name: 'Gorra E2E',
      categoryId: 'c1',
      variants: [{ id: 'p2-u', label: 'Única', stock: 0, sortOrder: 0 }],
    }),
    product({ id: 'p3', name: 'Bufanda E2E', active: false, visible: false, categoryId: 'c2' }),
    product({ id: 'p4', name: 'Medias E2E', active: false, visible: false, price: 0 }),
    product({ id: 'p5', name: 'Chaleco E2E', categoryId: 'c3', visible: false }),
  ];
  const settings = {
    schoolId: 's1',
    schoolName: 'Colegio E2E',
    slug: 'colegio-e2e',
    status: 'OPEN',
    currencyCode: 'USD',
  };
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn();
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  type Fixture = ReturnType<typeof TestBed.createComponent<StoreProductsPage>>;

  async function render(
    options: { rows?: StoreProductRow[]; denied?: boolean; settings?: object; url?: string; admin?: boolean } = {},
  ) {
    TestBed.configureTestingModule({
      providers: [provideI18n(), 
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
        { provide: Modal, useValue: { open: vi.fn() } },
        { provide: Auth, useValue: { hasPermission: () => options.admin ?? true } },
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    if (options.url) await router.navigateByUrl(options.url);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(StoreProductsPage);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    if (options.denied) {
      const forbidden = { status: 403, statusText: 'Forbidden' };
      http.expectOne(`${BASE}/admin/products?schoolId=s1`).flush({}, forbidden);
      http.expectOne(`${BASE}/admin/categories?schoolId=s1`).flush({}, forbidden);
      http.expectOne(`${BASE}/manage/schools/s1/settings`).flush({}, forbidden);
    } else {
      http.expectOne(`${BASE}/admin/products?schoolId=s1`).flush(options.rows ?? products);
      http.expectOne(`${BASE}/admin/categories?schoolId=s1`).flush(categories);
      http.expectOne(`${BASE}/manage/schools/s1/settings`).flush(options.settings ?? settings);
    }
    await settle(fixture);
    return fixture;
  }

  async function settle(fixture: Fixture) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const q = (f: { nativeElement: HTMLElement }, id: string) => f.nativeElement.querySelector(`[data-testid="${id}"]`);
  const qa = (f: { nativeElement: HTMLElement }, id: string) =>
    Array.from(f.nativeElement.querySelectorAll(`[data-testid="${id}"]`));
  const row = (f: Fixture, name: string) => qa(f, 'product-row').find((r) => r.getAttribute('data-name') === name)!;
  const names = (f: Fixture) => qa(f, 'product-name').map((n) => text(n));

  afterEach(() => {
    http.verify();
    vi.clearAllMocks();
  });

  it('groups products under their category in order, with Sin categoría last and the count of each group', async () => {
    const f = await render();
    expect(qa(f, 'group-name').map((n) => text(n))).toEqual(['Uniformes', 'Útiles', 'Oculta', 'Sin categoría']);
    expect(qa(f, 'group-count').map((n) => text(n))).toEqual(['2 productos', '1 producto', '1 producto', '1 producto']);
    expect(qa(f, 'group-hidden').map((n) => text(n))).toEqual(['Oculta']);
    expect(names(f)).toEqual(['Polo E2E', 'Gorra E2E', 'Bufanda E2E', 'Chaleco E2E', 'Medias E2E']);
  });

  it('shows the price, Sin precio at 0, and the stock of each size with its word', async () => {
    const f = await render();
    const polo = row(f, 'Polo E2E');
    expect(text(polo.querySelector('[data-testid="product-price"]'))).toBe('$12.50');
    expect(qa({ nativeElement: polo as HTMLElement }, 'stock-chip').map((c) => text(c))).toEqual([
      'M · 3 · Poco inventario',
      'L · 12',
    ]);
    expect(text(row(f, 'Gorra E2E').querySelector('[data-testid="stock-chip"]'))).toBe('Única · Agotado');
    expect(text(row(f, 'Medias E2E').querySelector('[data-testid="product-price"]'))).toBe('Sin precio');
  });

  it('puts a real switch with the product in its name on each row, on for visible ones', async () => {
    const f = await render();
    const polo = row(f, 'Polo E2E').querySelector<HTMLInputElement>('[data-testid="product-visible"]')!;
    expect(polo.getAttribute('role')).toBe('switch');
    expect(polo.getAttribute('aria-label')).toBe('Visible: Polo E2E');
    expect(polo.checked).toBe(true);
    expect(row(f, 'Bufanda E2E').querySelector<HTMLInputElement>('[data-testid="product-visible"]')!.checked).toBe(
      false,
    );
  });

  it('says a visible product of a hidden category is not seen', async () => {
    const f = await render();
    expect(text(row(f, 'Chaleco E2E').querySelector('[data-testid="product-hidden-by-category"]'))).toBe(
      'No se ve: la categoría está oculta',
    );
    expect(row(f, 'Polo E2E').querySelector('[data-testid="product-hidden-by-category"]')).toBeNull();
  });

  it('counts each filter and filters by what a buyer sees, what is hidden and what is sold out', async () => {
    const f = await render();
    const click = async (id: string) => {
      (q(f, `filter-${id}`) as HTMLElement).click();
      await settle(f);
    };
    expect(qa(f, 'product-row')).toHaveLength(5);
    expect(['todos', 'visibles', 'ocultos', 'sin-inventario'].map((id) => text(q(f, `filter-${id}`)))).toEqual([
      'Todos 5',
      'Visibles 2',
      'Ocultos 3',
      'Sin inventario 1',
    ]);
    await click('visibles');
    expect(names(f)).toEqual(['Polo E2E', 'Gorra E2E']);
    await click('ocultos');
    expect(names(f)).toEqual(['Bufanda E2E', 'Chaleco E2E', 'Medias E2E']);
  });

  it('lists only products with every size at 0 under Sin inventario', async () => {
    const f = await render({
      rows: products.map((p) =>
        p.id === 'p2' || p.id === 'p3'
          ? { ...p, variants: [{ id: `${p.id}-v`, label: 'U', stock: 0, sortOrder: 0 }] }
          : p,
      ),
    });
    (q(f, 'filter-sin-inventario') as HTMLElement).click();
    await settle(f);
    expect(names(f)).toEqual(['Gorra E2E', 'Bufanda E2E']);
  });

  it('reads the filter from the URL', async () => {
    const f = await render({ url: '/x?ver=ocultos' });
    expect(names(f)).toEqual(['Bufanda E2E', 'Chaleco E2E', 'Medias E2E']);
  });

  it('searches by name without caring about case or accents', async () => {
    const rows = [...products, product({ id: 'p6', name: 'Bolígrafo', categoryId: 'c2' })];
    const f = await render({ rows, url: '/y?search=boligrafo' });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await settle(f);
    expect(names(f)).toEqual(['Bolígrafo']);
  });

  it('shows the empty state with no products', async () => {
    const f = await render({ rows: [] });
    expect(q(f, 'products-empty')).not.toBeNull();
  });

  it('offers the template on the empty state to admins, and reloads the table after using it (FR .14)', async () => {
    const f = await render({ rows: [] });
    const button = () => q(f, 'use-template') as HTMLButtonElement;
    expect(text(button())).toBe('Usar la plantilla');
    button().click();
    await settle(f);
    const post = http.expectOne(`${BASE}/manage/schools/s1/template`);
    expect(post.request.method).toBe('POST');
    expect(button().disabled).toBe(true);
    post.flush({ created: 8, skipped: 0 });
    expect(toast.showSuccess).toHaveBeenCalledWith('Se agregaron 8 productos de la plantilla.');
    await settle(f);
    http.expectOne(`${BASE}/admin/products?schoolId=s1`).flush(products);
    http.expectOne(`${BASE}/admin/categories?schoolId=s1`).flush(categories);
    await settle(f);
    expect(q(f, 'products-empty')).toBeNull();
  });

  it('shows the API message when the template fails, and enables the button again', async () => {
    const f = await render({ rows: [] });
    (q(f, 'use-template') as HTMLButtonElement).click();
    http
      .expectOne(`${BASE}/manage/schools/s1/template`)
      .flush({ message: 'Solo la administración puede usar la plantilla.' }, { status: 403, statusText: 'Forbidden' });
    await settle(f);
    expect(toast.showError).toHaveBeenCalledWith('Solo la administración puede usar la plantilla.');
    expect((q(f, 'use-template') as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not show the template button to a store manager', async () => {
    const f = await render({ rows: [], admin: false });
    expect(q(f, 'products-empty')).not.toBeNull();
    expect(q(f, 'use-template')).toBeNull();
  });

  it('shows no results when the search matches none', async () => {
    const f = await render({ url: '/z?search=nada' });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await settle(f);
    expect(q(f, 'products-no-results')).not.toBeNull();
  });

  it('switching on sends active and reloads the list', async () => {
    const f = await render();
    const input = row(f, 'Bufanda E2E').querySelector<HTMLInputElement>('[data-testid="product-visible"]')!;
    input.checked = true;
    input.dispatchEvent(new Event('change'));
    const patch = http.expectOne((r) => r.method === 'PATCH' && r.url === `${BASE}/admin/products`);
    expect(patch.request.body).toEqual({ id: 'p3', active: true });
    patch.flush({});
    await settle(f);
    http.expectOne(`${BASE}/admin/products?schoolId=s1`).flush(products);
    await settle(f);
    expect(toast.showError).not.toHaveBeenCalled();
  });

  it('snaps the switch back and shows the reason when the API refuses (BR .20)', async () => {
    const f = await render();
    const input = row(f, 'Medias E2E').querySelector<HTMLInputElement>('[data-testid="product-visible"]')!;
    input.checked = true;
    input.dispatchEvent(new Event('change'));
    http
      .expectOne((r) => r.method === 'PATCH')
      .flush({ message: 'Pon un precio antes de mostrar el producto.' }, { status: 400, statusText: 'Bad Request' });
    await settle(f);
    expect(input.checked).toBe(false);
    expect(toast.showError).toHaveBeenCalledWith('Pon un precio antes de mostrar el producto.');
  });

  it('offers Eliminar only for products with no orders, and Ocultar or Mostrar by state', async () => {
    const f = await render();
    const actions = (name: string) =>
      f.debugElement
        .queryAll((d) => d.name === 'ui-row-actions')
        .map((d) => d.componentInstance.actions() as { id: string; label: string; hidden?: boolean }[])
        [qa(f, 'product-row').indexOf(row(f, name))].filter((a) => !a.hidden)
        .map((a) => a.label);
    expect(actions('Polo E2E')).toEqual(['Editar', 'Ocultar']);
    expect(actions('Bufanda E2E')).toEqual(['Editar', 'Mostrar', 'Eliminar']);
  });

  it('asks before deleting, and reloads after', async () => {
    confirm.mockReturnValue(of(true));
    const f = await render();
    const rows = f.debugElement.queryAll((d) => d.name === 'ui-row-actions');
    rows[qa(f, 'product-row').indexOf(row(f, 'Bufanda E2E'))].componentInstance.action.emit('delete');
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: '¿Eliminar Bufanda E2E?', message: 'No se puede deshacer.' }),
    );
    http.expectOne((r) => r.method === 'DELETE' && r.url === `${BASE}/admin/products/p3`).flush(true);
    await settle(f);
    http.expectOne(`${BASE}/admin/products?schoolId=s1`).flush(products);
  });

  it('shows the 409 reason when the product got orders meanwhile', async () => {
    confirm.mockReturnValue(of(true));
    const f = await render();
    const rows = f.debugElement.queryAll((d) => d.name === 'ui-row-actions');
    rows[qa(f, 'product-row').indexOf(row(f, 'Bufanda E2E'))].componentInstance.action.emit('delete');
    http
      .expectOne((r) => r.method === 'DELETE')
      .flush(
        { message: 'Este producto tiene pedidos; ocúltalo en lugar de borrarlo.' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle(f);
    expect(toast.showError).toHaveBeenCalledWith('Este producto tiene pedidos; ocúltalo en lugar de borrarlo.');
    http.expectOne(`${BASE}/admin/products?schoolId=s1`).flush(products);
  });

  it('links Nuevo producto and Editar to the editor in the back office, with or without a store link', async () => {
    const f = await render({ settings: { ...settings, slug: null } });
    expect(q(f, 'new-product')?.getAttribute('href')).toBe('/store/manage/s1/productos/nuevo');
    const edit = f.debugElement
      .queryAll((d) => d.name === 'ui-row-actions')[0]
      .componentInstance.actions() as { id: string; link?: string[]; disabled?: boolean }[];
    expect(edit.find((a) => a.id === 'edit')).toMatchObject({
      link: ['/store/manage', 's1', 'productos', 'p1'],
    });
    expect(edit.find((a) => a.id === 'edit')?.disabled).toBeFalsy();
  });

  it('opens the Categorías sheet from its button', async () => {
    const f = await render();
    (q(f, 'open-categories') as HTMLElement).click();
    await settle(f);
    expect(f.nativeElement.querySelector('dialog')?.hasAttribute('open')).toBe(true);
  });

  it('opens the sheet from ?categorias=1 and clears the param', async () => {
    const f = await render({ url: '/p?categorias=1' });
    expect(f.nativeElement.querySelector('dialog')?.hasAttribute('open')).toBe(true);
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { categorias: null } }));
  });

  it('shows the no-access message on 403, like the other back-office pages', async () => {
    const f = await render({ denied: true });
    expect(text(q(f, 'store-denied'))).toContain('No tienes acceso a esta tienda.');
    expect(q(f, 'product-row')).toBeNull();
  });

  it('sends an OFF store to the entry', async () => {
    await render({ settings: { ...settings, status: 'OFF' } });
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's1'], { replaceUrl: true });
  });
});
