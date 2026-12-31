import { provideI18n } from '../../core/i18n/i18n';
import { SchoolContext } from '#/shared';
import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Storefront, StorefrontInfo } from '../storefront.service';
import ProductDetail from './product-detail';

/** STO-001-S07 FR .15 / BR .18: size chips, the stock note, the quantity cap and the paused guard. */
describe('ProductDetail (STO-001-S07)', () => {
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const polo = {
    id: 'p1',
    name: 'Polo E2E',
    price: '12',
    description: null,
    imageUrl: null,
    soldOut: false,
    variants: [
      { id: 'vs', label: 'S', stock: 0 },
      { id: 'vm', label: 'M', stock: 3 },
      { id: 'vl', label: 'L', stock: 9 },
    ],
  };
  const info = (over: Partial<StorefrontInfo> = {}): StorefrontInfo => ({
    status: 'OPEN',
    name: 'Tienda',
    description: null,
    pickupEnabled: true,
    classroomDeliveryEnabled: false,
    cardEnabled: true,
    useSchoolBranding: true,
    reopenSubscribed: false,
    pickupLocation: null,
    pickupHours: null,
    pauseMessage: null,
    reopensAt: null,
    ...over,
  });

  async function render(product = polo, setup: (s: Storefront) => void = () => undefined) {
    TestBed.configureTestingModule({
      providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: Toast, useValue: toast }],
    });
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    const storefront = TestBed.inject(Storefront);
    storefront.info.set(info());
    setup(storefront);
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ProductDetail);
    fixture.componentRef.setInput('id', 'p1');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/public/products/p1').flush(product);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  const el = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const q = (f: { nativeElement: unknown }, id: string) => el(f).querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;
  const text = (f: { nativeElement: unknown }) => el(f).textContent?.replace(/\s+/g, ' ') ?? '';

  beforeEach(() => {
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
  });
  afterEach(() => http.verify());

  describe('digital product (STO-001-S10)', () => {
    const entrada = (over: Record<string, unknown> = {}) => ({
      ...polo,
      name: 'Entrada E2E',
      fulfillment: 'DIGITAL',
      eventAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      variants: [{ id: 'vu', label: 'Única', stock: 10 }],
      ...over,
    });

    it('shows the badge and the date, has no size picker and can be added', async () => {
      const f = await render(entrada());
      expect(q(f, 'badge-digital')?.textContent).toContain('Entrada digital');
      expect(q(f, 'product-event')?.textContent).toMatch(/\d/);
      expect(q(f, 'sizes')).toBeNull();
      expect(q(f, 'add-to-cart')?.disabled).toBe(false);
    });

    it('says Evento finalizado once the event has passed and cannot be added', async () => {
      const f = await render(entrada({ eventAt: new Date(Date.now() - 86_400_000).toISOString() }));
      expect(q(f, 'event-ended')?.textContent).toContain('Evento finalizado');
      expect(q(f, 'event-ended')?.disabled).toBe(true);
      expect(q(f, 'add-to-cart')).toBeNull();
    });
  });

  it('chooses the first size with stock, crosses out a sold-out size and notes the few that are left', async () => {
    const f = await render();
    expect(q(f, 'size-M')?.getAttribute('aria-checked')).toBe('true');
    expect(q(f, 'size-S')?.disabled).toBe(true);
    expect(q(f, 'size-S')?.classList.contains('line-through')).toBe(true);
    expect(q(f, 'stock-note')?.textContent).toContain('Quedan 3 en talla M.');
  });

  it('shows no note for a size with more than 5 units, and the note returns on a low size', async () => {
    const f = await render();
    q(f, 'size-L')!.click();
    f.detectChanges();
    expect(q(f, 'stock-note')).toBeNull();
    q(f, 'size-M')!.click();
    f.detectChanges();
    expect(q(f, 'stock-note')).not.toBeNull();
  });

  it('caps the quantity at the size stock and sends it', async () => {
    const f = await render();
    for (let i = 0; i < 5; i++) {
      q(f, 'qty-plus')!.click();
      f.detectChanges();
    }
    expect(q(f, 'qty')?.textContent?.trim()).toBe('3');
    expect(q(f, 'qty-plus')?.disabled).toBe(true);
    q(f, 'qty-minus')!.click();
    f.detectChanges();
    q(f, 'add-to-cart')!.click();
    const req = http.expectOne('/api/v1/store/cart/items');
    expect(req.request.body).toEqual({ variantId: 'vm', quantity: 2, studentId: null });
    req.flush({});
    expect(toast.showSuccess).toHaveBeenCalled();
  });

  it("shows the API's stock message instead of a fixed one", async () => {
    const f = await render();
    q(f, 'add-to-cart')!.click();
    http
      .expectOne('/api/v1/store/cart/items')
      .flush({ message: 'Stock insuficiente para: Polo E2E (M)' }, { status: 409, statusText: 'Conflict' });
    f.detectChanges();
    expect(q(f, 'add-error')?.textContent).toContain('Stock insuficiente para: Polo E2E (M)');
  });

  it('reads Agotado and disables the button when every size is at 0', async () => {
    const f = await render({ ...polo, variants: polo.variants.map((v) => ({ ...v, stock: 0 })) });
    const button = Array.from(el(f).querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Agotado');
    expect(button?.disabled).toBe(true);
    expect(q(f, 'add-to-cart')).toBeNull();
  });

  it('disables Agregar al carrito while the store is paused', async () => {
    const f = await render(polo, (s) => s.info.set(info({ status: 'PAUSED' })));
    expect(q(f, 'add-to-cart')?.disabled).toBe(true);
    expect(text(f)).toContain('Polo E2E');
  });

  it('hides buying for a student but keeps the page readable', async () => {
    const f = await render(polo, (s) => s.canBuy.set(false));
    expect(q(f, 'add-to-cart')).toBeNull();
    expect(q(f, 'qty')).toBeNull();
    expect(text(f)).toContain('Polo E2E');
  });
});
