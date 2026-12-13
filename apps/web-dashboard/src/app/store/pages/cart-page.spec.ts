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
  const lines = [
    { id: 'c1', quantity: 2, product: { name: 'Polo E2E', price: '12.50' }, variant: { label: 'M', stock: 5 } },
    { id: 'c2', quantity: 1, product: { name: 'Gorra E2E', price: '4' }, variant: { label: 'Única', stock: 3 } },
  ];

  async function render(paused = false) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    TestBed.inject(SchoolContext).currentSchoolId.set('s1');
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    if (paused) {
      TestBed.inject(Storefront).info.set({ status: 'PAUSED' } as never);
    }
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CartPage);
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/store/cart').flush(lines);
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
    expect(el.querySelector('[data-testid="cart-total"]')?.textContent).toContain('29.00');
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
