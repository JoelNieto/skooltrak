import { provideI18n } from '../../core/i18n/i18n';
import { SchoolContext } from '#/shared';
import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Storefront } from '../storefront.service';
import StoreLayout from './store-layout';

/** STO-001-S07 FR .15 / .20: the header, branding, *Avisarme cuando abra* and the student view. */
describe('StoreLayout (STO-001-S07)', () => {
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const store = {
    status: 'OPEN',
    name: 'Tienda E2E',
    description: null,
    pickupEnabled: true,
    cardEnabled: true,
    useSchoolBranding: true,
    reopenSubscribed: false,
    pickupLocation: 'Biblioteca',
    pickupHours: '7:30 a 9:00',
    pauseMessage: null,
    reopensAt: null,
  };

  let options: Record<string, unknown> = { methods: ['CARD'], children: [], canBuyForMe: false, selfDeliveryMethods: [] };
  const flushCart = () => {
    http.match((r) => r.url === '/api/v1/store/cart').forEach((r) => r.flush([]));
    http.match((r) => r.url === '/api/v1/store/checkout/options').forEach((r) => r.flush(options));
  };

  async function render(over: { store?: Record<string, unknown>; canBuy?: boolean } = {}) {
    TestBed.configureTestingModule({
      providers: [provideI18n(), 
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Toast, useValue: toast },
        // The store route carries the slug; the layout reads it from its (parent) route.
        { provide: ActivatedRoute, useValue: { parent: null, paramMap: of({ get: () => 'colegio-e2e' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreLayout);
    fixture.detectChanges();
    http.match('/api/v1/auth/me').forEach((r) => r.flush({}));
    http.expectOne('/api/v1/store/public/schools/by-slug/colegio-e2e').flush({
      id: 's1',
      name: 'Colegio E2E',
      slug: 'colegio-e2e',
      currencyCode: 'USD',
      logoUrl: 'https://example.test/logo.png',
      canOperate: false,
      canBuy: over.canBuy ?? true,
      store: { ...store, ...over.store },
    });
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      flushCart();
    }
    fixture.detectChanges();
    return fixture;
  }
  const el = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const q = (f: { nativeElement: unknown }, id: string) => el(f).querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  beforeEach(() => {
    toast.showError.mockReset();
    options = { methods: ['CARD'], children: [], canBuyForMe: false, selfDeliveryMethods: [] };
    sessionStorage.clear();
  });
  afterEach(() => {
    flushCart();
    http.verify();
  });

  const kid = (id: string, firstName: string) => ({ id, firstName, classGroupName: '7°A', deliveryMethods: ['PICKUP'] });

  it('a guardian with two children sees Comprando para with the first one chosen, and can switch (S08)', async () => {
    options = { ...options, children: [kid('ana', 'Ana'), kid('beto', 'Beto')] };
    const f = await render();
    expect(q(f, 'buying-for')?.textContent).toContain('Comprando para:');
    expect(q(f, 'buying-for-Ana')?.getAttribute('aria-checked')).toBe('true');
    q(f, 'buying-for-Beto')?.click();
    f.detectChanges();
    expect(q(f, 'buying-for-Beto')?.getAttribute('aria-checked')).toBe('true');
    expect(sessionStorage.getItem('store-buying-for:s1')).toBe('beto');
  });

  it('a guardian with one child sees Comprando para Ana and no choice (S08)', async () => {
    options = { ...options, children: [kid('ana', 'Ana')] };
    const f = await render();
    expect(q(f, 'buying-for')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Comprando para Ana');
    expect(el(f).querySelectorAll('[data-testid^="buying-for-"]')).toHaveLength(0);
  });

  it('teachers and staff see no Comprando para (S08)', async () => {
    options = { ...options, canBuyForMe: true, selfDeliveryMethods: ['PICKUP'] };
    const f = await render();
    expect(q(f, 'buying-for')).toBeNull();
  });

  it('shows En su salón in the header when the store delivers to classrooms (S08)', async () => {
    const f = await render({ store: { classroomDeliveryEnabled: true } });
    expect(q(f, 'store-classroom')?.textContent?.trim()).toBe('En su salón');
  });

  it('says how the family gets the order and pays, with the school logo', async () => {
    const f = await render();
    expect(q(f, 'store-pickup')?.textContent?.trim()).toBe('Retiro en Biblioteca · 7:30 a 9:00');
    expect(q(f, 'store-card')?.textContent?.trim()).toBe('Pago con tarjeta');
    expect(q(f, 'store-logo')).not.toBeNull();
    expect(el(f).querySelector('[data-store-brand]')).toBeNull();
  });

  it('with branding off shows the store icon and the neutral accent', async () => {
    const f = await render({ store: { useSchoolBranding: false } });
    expect(q(f, 'store-logo')).toBeNull();
    expect(q(f, 'store-icon')).not.toBeNull();
    expect(el(f).querySelector('[data-store-brand="off"]')).not.toBeNull();
  });

  it('leaves out the pickup line when pickup is off and the card line when card is off', async () => {
    const f = await render({ store: { pickupEnabled: false, pickupLocation: null, pickupHours: null, cardEnabled: false } });
    expect(q(f, 'store-how')).toBeNull();
  });

  it('a paused store offers Avisarme cuando abra and Cancelar aviso', async () => {
    const f = await render({ store: { status: 'PAUSED', pauseMessage: 'Inventario', reopensAt: '2027-01-08T05:00:00.000Z' } });
    expect(el(f).textContent).toContain('Inventario');
    q(f, 'reopen-subscribe')!.click();
    http.expectOne('/api/v1/store/schools/s1/reopen-subscription').flush({ subscribed: true });
    f.detectChanges();
    expect(q(f, 'reopen-subscribed')?.textContent).toContain('Te avisaremos cuando abra');
    q(f, 'reopen-cancel')!.click();
    const req = http.expectOne('/api/v1/store/schools/s1/reopen-subscription');
    expect(req.request.method).toBe('DELETE');
    req.flush({ subscribed: false });
    f.detectChanges();
    expect(q(f, 'reopen-subscribe')).not.toBeNull();
  });

  it('shows Te avisaremos when the lookup says the caller is subscribed', async () => {
    const f = await render({ store: { status: 'PAUSED', reopenSubscribed: true } });
    expect(q(f, 'reopen-subscribed')).not.toBeNull();
    expect(q(f, 'reopen-subscribe')).toBeNull();
  });

  it('a buyer sees Mis pedidos, also when the store is paused', async () => {
    const open = await render();
    expect(q(open, 'my-orders-link')?.textContent?.trim()).toBe('Mis pedidos');
    TestBed.resetTestingModule();
    const paused = await render({ store: { status: 'PAUSED' } });
    expect(q(paused, 'my-orders-link')).not.toBeNull();
  });

  it('a student sees no Mis pedidos', async () => {
    const f = await render({ canBuy: false });
    expect(q(f, 'my-orders-link')).toBeNull();
  });

  it('a student sees no cart button and no Avisarme cuando abra', async () => {
    const f = await render({ canBuy: false, store: { status: 'PAUSED' } });
    expect(Array.from(el(f).querySelectorAll('a')).some((a) => a.textContent?.includes('Carrito'))).toBe(false);
    expect(q(f, 'reopen-subscribe')).toBeNull();
    expect(TestBed.inject(Storefront).canBuy()).toBe(false);
    expect(TestBed.inject(SchoolContext).currentSchoolId()).toBe('s1');
  });
});
