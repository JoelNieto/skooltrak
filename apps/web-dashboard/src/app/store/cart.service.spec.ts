import { SchoolContext } from '#/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CartService } from './cart.service';

/** The cart API nests the product under the variant: `line.variant.product`. */
describe('CartService', () => {
  it('totals the cart from the real API shape', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(SchoolContext).currentSchoolId.set('s1');
    const http = TestBed.inject(HttpTestingController);
    const cart = TestBed.inject(CartService);
    TestBed.tick();
    http.expectOne((r) => r.url === '/api/v1/store/cart').flush([
      { id: 'c1', quantity: 2, variant: { label: 'M', stock: 5, product: { name: 'Polo E2E', price: '12.50' } } },
      { id: 'c2', quantity: 1, variant: { label: 'Única', stock: 3, product: { name: 'Gorra E2E', price: '4' } } },
    ]);
    await Promise.resolve();
    TestBed.tick();
    expect(cart.itemCount()).toBe(3);
    expect(cart.subtotal()).toBe(29);
    http.verify();
  });
});
