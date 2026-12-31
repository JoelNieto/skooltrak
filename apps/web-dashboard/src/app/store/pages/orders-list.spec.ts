import { provideI18n } from '../../core/i18n/i18n';
import { SchoolContext } from '#/shared';
import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import OrdersList from './orders-list';

/** STO-001-S16 FR .19: *En curso* and *Anteriores*, payment wording, the pickup code and *Pagar*. */
describe('OrdersList (STO-001-S16)', () => {
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const order = (over: Record<string, unknown>) => ({
    id: 'o',
    number: 1,
    numberLabel: 'T-0001',
    createdAt: '2026-12-10T15:00:00.000Z',
    status: 'PENDING',
    paymentStatus: 'PAID',
    paymentMethod: 'CARD',
    total: '20',
    pickupCode: null,
    ...over,
  });
  const orders = [
    order({ id: 'a', number: 1, numberLabel: 'T-0001', status: 'CONFIRMED' }),
    order({ id: 'b', number: 2, numberLabel: 'T-0002', status: 'PENDING', paymentStatus: 'FAILED' }),
    order({ id: 'c', number: 3, numberLabel: 'T-0003', status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'COUNTER' }),
    order({ id: 'd', number: 4, numberLabel: 'T-0004', status: 'READY', pickupCode: '2290' }),
    order({ id: 'e', number: 5, numberLabel: 'T-0005', status: 'DELIVERED' }),
    order({ id: 'f', number: 6, numberLabel: 'T-0006', status: 'CANCELLED', paymentStatus: 'REFUNDED' }),
  ];

  async function render(rows: unknown[] = orders) {
    TestBed.configureTestingModule({
      providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: Toast, useValue: toast }],
    });
    TestBed.inject(SchoolContext).currentSchoolId.set('s1');
    TestBed.inject(SchoolContext).currencyCode.set('USD');
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OrdersList);
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/store/orders').flush(rows);
    // The table shows its skeleton for a moment before the rows.
    await new Promise((resolve) => setTimeout(resolve, 700));
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const rowsOf = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('[data-testid="order-row"]')).map((r) => r.textContent?.replace(/\s+/g, ' ') ?? '');

  afterEach(() => http.verify());

  it('opens on En curso with the Nuevo, Preparando and Listo orders, and the counts', async () => {
    const { el } = await render();
    const rows = rowsOf(el);
    expect(rows).toHaveLength(4);
    expect(rows.join('|')).not.toContain('T-0005');
    expect(rows.join('|')).not.toContain('T-0006');
    expect(el.querySelector('[data-testid="tab-open"]')?.textContent).toContain('4');
    expect(el.querySelector('[data-testid="tab-past"]')?.textContent).toContain('2');
  });

  it('the for column: a child, "Mí" for a teacher\'s own order, "—" for a guardian\'s order without a child', async () => {
    const { el } = await render([
      order({ id: 'a', studentName: 'Ana', forSelf: false }),
      order({ id: 'b', studentName: null, forSelf: true }),
      order({ id: 'c', studentName: null, forSelf: false }),
    ]);
    const cells = Array.from(el.querySelectorAll('[data-testid="order-for"]')).map((c) => c.textContent?.trim());
    expect(cells.sort()).toEqual(['Ana', 'Mí', '—'].sort());
  });

  it('words the payment: Pagado, Pago pendiente, Pagas al retirar', async () => {
    const { el } = await render();
    const byNumber = (n: string) => rowsOf(el).find((r) => r.includes(n)) ?? '';
    expect(byNumber('T-0001')).toContain('Pagado');
    expect(byNumber('T-0002')).toContain('Pago pendiente');
    expect(byNumber('T-0003')).toContain('Pagas al retirar');
    expect(byNumber('T-0001')).toContain('Retiro en la tienda');
  });

  it('an unpaid family-account order reads "Cargado a tu cuenta familiar" with Ver estado de cuenta, never Pagar (S09)', async () => {
    const { el } = await render([
      order({ id: 'g', number: 7, numberLabel: 'T-0007', status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'FAMILY_ACCOUNT' }),
      order({ id: 'h', number: 8, numberLabel: 'T-0008', status: 'CONFIRMED', paymentStatus: 'PAID', paymentMethod: 'FAMILY_ACCOUNT' }),
    ]);
    const unpaid = rowsOf(el).find((r) => r.includes('T-0007')) ?? '';
    expect(unpaid).toContain('Cargado a tu cuenta familiar');
    expect(unpaid).toContain('Ver estado de cuenta');
    expect(unpaid).not.toContain('Pagar');
    const paid = rowsOf(el).find((r) => r.includes('T-0008')) ?? '';
    expect(paid).toContain('Pagado');
    expect(paid).not.toContain('Ver estado de cuenta');
    expect(el.querySelectorAll('[data-testid="view-statement"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="view-statement"]')?.getAttribute('href')).toBe('/parent/finances');
  });

  it('shows the pickup code of a Listo order with the instruction', async () => {
    const { el } = await render();
    const ready = rowsOf(el).find((r) => r.includes('T-0004')) ?? '';
    expect(ready).toContain('Muestra este código en la tienda');
    expect(ready).toContain('2290');
  });

  it('offers Pagar only on an unpaid card order', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('[data-testid="pay-order"]')).toHaveLength(1);
    expect(rowsOf(el).find((r) => r.includes('T-0002'))).toContain('Pagar');
  });

  it('Anteriores holds Entregado and Cancelado (Reembolsado)', async () => {
    const { fixture, el } = await render();
    (el.querySelector('[data-testid="tab-past"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const rows = rowsOf(el);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.includes('T-0006'))).toContain('Reembolsado');
    expect(rows.find((r) => r.includes('T-0005'))).toContain('Entregado');
  });

  it('shows the empty states', async () => {
    const { fixture, el } = await render([order({ status: 'DELIVERED' })]);
    expect(el.textContent).toContain('No tienes pedidos en curso.');
    (el.querySelector('[data-testid="tab-past"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(rowsOf(el)).toHaveLength(1);
  });

  it('shows "Aún no tienes pedidos anteriores." when there are none', async () => {
    const { fixture, el } = await render([order({ status: 'PENDING' })]);
    (el.querySelector('[data-testid="tab-past"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Aún no tienes pedidos anteriores.');
  });

  it('Pagar runs the payment and reloads the list', async () => {
    const { fixture, el } = await render();
    (el.querySelector('[data-testid="pay-order"]') as HTMLButtonElement).click();
    const payment = http.expectOne('/api/v1/store/payments/process');
    expect(payment.request.body).toEqual({ orderIds: ['b'], simulateSuccess: true });
    payment.flush({ id: 'b', paymentStatus: 'PAID' });
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/v1/store/orders').flush(orders);
    expect(toast.showSuccess).toHaveBeenCalled();
  });
});
