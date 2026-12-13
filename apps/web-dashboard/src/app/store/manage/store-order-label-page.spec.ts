import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StoreOrderDetail } from '../store-api.service';
import StoreOrderLabelPage from './store-order-label-page';

/** STO-001-S18 FR .10, BR .16: the half-page order label. */
describe('StoreOrderLabelPage (STO-001-S18)', () => {
  vi.setConfig({ testTimeout: 15_000 });
  const pickup: StoreOrderDetail = {
    id: 'o2',
    number: 2,
    numberLabel: 'T-0002',
    status: 'READY',
    paymentStatus: 'PAID',
    paymentMethod: 'CARD',
    deliveryMethod: 'PICKUP',
    studentId: 'S2',
    studentName: 'Beto',
    studentLastName: 'Díaz',
    classGroupName: '7°A E2E',
    total: 20,
    notes: null,
    createdAt: '2026-12-10T14:00:00.000Z',
    readyAt: null,
    deliveredAt: null,
    cancelledAt: null,
    cancelReason: null,
    pickupCode: '4821',
    buyer: { id: 'u1', name: 'Ángela Pérez' },
    deliveredByName: null,
    cancelledByName: null,
    currencyCode: 'USD',
    pickup: { enabled: true, location: 'Biblioteca', hours: '7:30 a 9:00' },
    actions: null,
    items: [{ id: 'i1', quantity: 2, unitPrice: 10, variantLabel: 'M', product: { name: 'Polo E2E' } }],
  };
  let http: HttpTestingController;

  async function render(order: StoreOrderDetail, schools: unknown[] = [{ schoolId: 's1', logoUrl: null }]) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreOrderLabelPage);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.componentRef.setInput('orderId', order.id);
    fixture.detectChanges();
    http.expectOne('/api/v1/store/manage/schools/s1/settings').flush({ name: 'Tienda E2E', schoolName: 'Colegio E2E' });
    http.expectOne('/api/v1/store/manage/schools').flush(schools);
    http.expectOne(`/api/v1/store/orders/${order.id}`).flush(order);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const byId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const text = (e: HTMLElement | null) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  afterEach(() => http.verify());

  it('a pickup order shows the number, who it is for, the place, the items and the pickup code', async () => {
    const el = await render(pickup);
    expect(text(byId(el, 'label-store'))).toBe('Tienda E2E');
    expect(text(byId(el, 'label-number'))).toBe('T-0002');
    expect(text(byId(el, 'label-for'))).toBe('Para Beto · 7°A E2E');
    expect(text(byId(el, 'label-delivery'))).toBe('Retiro en la tienda · Biblioteca');
    expect(text(byId(el, 'label-items'))).toBe('2 × Polo E2E (M)');
    expect(text(byId(el, 'label-code'))).toBe('Código de retiro: 4821');
  });

  it('a classroom order shows the classroom and no pickup code', async () => {
    const el = await render({ ...pickup, deliveryMethod: 'CLASSROOM', studentName: 'Ana' });
    expect(text(byId(el, 'label-for'))).toBe('Para Ana · 7°A E2E');
    expect(text(byId(el, 'label-delivery'))).toBe('En su salón · 7°A E2E');
    expect(byId(el, 'label-code')).toBeNull();
  });

  it('an own purchase reads "Para sí" with the buyer; a pre-S08 order reads the buyer', async () => {
    const own = await render({ ...pickup, studentName: null, studentId: null, forSelf: true });
    expect(text(byId(own, 'label-for'))).toBe('Para sí · Ángela Pérez');
    http.verify();
    TestBed.resetTestingModule();
    const old = await render({ ...pickup, studentName: null, studentId: null, forSelf: false });
    expect(text(byId(old, 'label-for'))).toBe('Ángela Pérez');
  });

  it('prints a cancelled order too', async () => {
    const el = await render({ ...pickup, status: 'CANCELLED' });
    expect(byId(el, 'label')).not.toBeNull();
    expect((byId(el, 'print-now') as HTMLButtonElement).disabled).toBe(false);
  });
});
