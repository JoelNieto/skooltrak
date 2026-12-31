import { provideI18n } from '../../core/i18n/i18n';
import { SchoolContext } from '#/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Catalog from './catalog';

/** STO-001-S07 FR .15 / BR .18: the cards say Agotado, Pocas unidades or Nuevo, and the size range. */
describe('Catalog (STO-001-S07)', () => {
  let http: HttpTestingController;
  const product = (over: Record<string, unknown>) => ({
    id: 'p',
    name: 'Producto',
    price: '10',
    imageUrl: null,
    soldOut: false,
    lowStock: false,
    isNew: false,
    totalStock: 20,
    sizeRange: 'S–XL',
    ...over,
  });

  async function render(products: unknown[]) {
    TestBed.configureTestingModule({ providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const school = TestBed.inject(SchoolContext);
    school.currentSchoolId.set('s1');
    school.currencyCode.set('USD');
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/store/public/categories').flush([]);
    http.expectOne((r) => r.url === '/api/v1/store/public/products').flush(products);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const cards = (el: HTMLElement) => Array.from(el.querySelectorAll('a')).map((a) => a.textContent?.replace(/\s+/g, ' ') ?? '');

  afterEach(() => http.verify());

  it('shows one badge per card in priority order and no Agotado on a product with stock', async () => {
    const el = await render([
      product({ id: 'a', name: 'Gorra E2E', soldOut: true, lowStock: false, isNew: true, totalStock: 0, sizeRange: 'Única' }),
      product({ id: 'b', name: 'Polo E2E', lowStock: true, isNew: true, totalStock: 3, sizeRange: 'M' }),
      product({ id: 'c', name: 'Libro', isNew: true }),
      product({ id: 'd', name: 'Mochila' }),
    ]);
    const [gorra, polo, libro, mochila] = cards(el);
    expect(gorra).toContain('Agotado');
    expect(gorra).not.toContain('Nuevo');
    expect(polo).toContain('Pocas unidades');
    expect(polo).not.toContain('Agotado');
    expect(polo).not.toContain('Nuevo');
    expect(polo).toContain('Tallas M');
    expect(libro).toContain('Nuevo');
    expect(libro).toContain('Tallas S–XL');
    expect(mochila).not.toMatch(/Agotado|Pocas unidades|Nuevo/);
    expect(gorra).toContain('Tallas Única');
  });

  it('a sold-out product stays listed and links to its page', async () => {
    const el = await render([product({ id: 'a', soldOut: true })]);
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/product/a');
  });

  it('shows the empty state when the store has no products', async () => {
    const el = await render([]);
    expect(el.querySelector('[data-testid="catalog-empty"]')?.textContent).toContain('Aún no hay productos en esta tienda.');
  });
});
