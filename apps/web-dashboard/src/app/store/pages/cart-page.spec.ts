import { provideI18n } from '../../core/i18n/i18n';
import { SchoolContext } from '#/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Storefront } from '../storefront.service';
import CartPage from './cart-page';

/** STO-001-S16: the cart's lines with size and quantity, the total and *Continuar* (off while paused). */
describe('CartPage (STO-001-S16)', () => {
  let http: HttpTestingController;
  const ana = { id: 'ana', firstName: 'Ana' };
  const beto = { id: 'beto', firstName: 'Beto' };
  const lines = [
    { id: 'c1', studentId: 'ana', student: ana, quantity: 2, variant: { label: 'M', stock: 5, product: { name: 'Polo E2E', price: '12.50' } } },
    { id: 'c2', studentId: 'beto', student: beto, quantity: 1, variant: { label: 'Única', stock: 3, product: { name: 'Gorra E2E', price: '4' } } },
  ];
  const options = {
    methods: ['CARD'],
    children: [ana, beto].map((c) => ({ ...c, classGroupName: null, deliveryMethods: ['PICKUP'] })),
    canBuyForMe: false,
    selfDeliveryMethods: [],
    pickupLocation: null,
    pickupHours: null,
  };

  async function render(paused = false) {
    TestBed.configureTestingModule({ providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    TestBed.inject(SchoolContext).currentSchoolId.set('s1');
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    TestBed.inject(Storefront).info.set({ status: paused ? 'PAUSED' : 'OPEN' } as never);
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CartPage);
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/store/cart').flush(lines);
    // STO-001-S08: the children for the move select (the cart's own storefront info says whether the store is known).
    http.match((r) => r.url === '/api/v1/store/checkout/options').forEach((r) => r.flush(options));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => http.verify());

  it('lists each line with its size and quantity, and the total', async () => {
    const el = await render();
    const rows = Array.from(el.querySelectorAll('[data-testid="cart-line"]')).map((r) => r.textContent?.replace(/\s+/g, ' '));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Polo E2E');
    expect(rows[0]).toContain('Talla: M');
    expect(rows[0]).toContain('12.50 c/u');
    expect(rows[0]).toContain('25.00');
    expect(rows[1]).toContain('Gorra E2E');
    expect(rows[1]).toContain('4.00');
    expect(el.querySelector('[data-testid="cart-total"]')?.textContent).toContain('29.00');
  });

  it('groups the lines under Para Ana and Para Beto, each with one line', async () => {
    const el = await render();
    const groups = Array.from(el.querySelectorAll('[data-testid="cart-group"]'));
    expect(groups.map((g) => g.querySelector('[data-testid="cart-group-title"]')?.textContent?.trim())).toEqual(['Para Ana', 'Para Beto']);
    expect(groups.map((g) => g.querySelectorAll('[data-testid="cart-line"]').length)).toEqual([1, 1]);
  });

  it('moves a line to another child with the select', async () => {
    const el = await render();
    const select = el.querySelectorAll('[data-testid="cart-move"]')[1] as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent?.trim())).toEqual(['Ana', 'Beto']);
    select.value = 'ana';
    select.dispatchEvent(new Event('change'));
    const patch = http.expectOne((r) => r.method === 'PATCH' && r.url === '/api/v1/store/cart/items');
    expect(patch.request.body).toEqual({ cartItemId: 'c2', studentId: 'ana' });
    patch.flush({});
    http.match((r) => r.url === '/api/v1/store/cart').forEach((r) => r.flush([]));
  });

  it('offers Continuar to the checkout', async () => {
    const el = await render();
    const next = el.querySelector('[data-testid="cart-continue"]');
    expect(next?.textContent).toContain('Continuar');
    expect(next?.tagName).toBe('A');
  });

  it('disables Continuar while the store is paused', async () => {
    const el = await render(true);
    const next = el.querySelector('[data-testid="cart-continue"]') as HTMLButtonElement;
    expect(next.tagName).toBe('BUTTON');
    expect(next.disabled).toBe(true);
  });
});
