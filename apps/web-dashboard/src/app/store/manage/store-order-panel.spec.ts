import { provideI18n } from '../../core/i18n/i18n';
import { Modal, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { StoreOrderDetail } from '../store-api.service';
import { StoreOrderPanel } from './store-order-panel';

/** STO-001-S04 FR .10: the side panel of an order, with its one forward step, Deshacer and Cancelar pedido. */
describe('StoreOrderPanel (STO-001-S04)', () => {
  // jsdom has no modal <dialog>: a stand-in for the sheet.
  beforeAll(() => {
    const proto = HTMLDialogElement.prototype;
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  });
  const order: StoreOrderDetail = {
    id: 'o1',
    number: 7,
    numberLabel: 'T-0007',
    status: 'PROCESSING',
    paymentStatus: 'PAID',
    total: 20,
    notes: 'Para Mateo',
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
    actions: { forward: 'READY', undo: 'CONFIRMED', cancel: true },
    items: [{ id: 'i1', quantity: 2, unitPrice: 10, variantLabel: 'M', product: { name: 'Polo' } }],
  };
  const openModal = vi.fn();
  const showError = vi.fn();
  let http: HttpTestingController;

  async function render(detail: StoreOrderDetail = order) {
    TestBed.configureTestingModule({
      providers: [provideI18n(), 
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Modal, useValue: { open: openModal } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreOrderPanel);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    fixture.componentRef.setInput('orderId', 'o1');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/orders/o1').flush(detail);
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, changed };
  }

  /** Lets the resource's reload effect run, so its request exists. */
  async function settle(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  const byId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  beforeEach(() => {
    openModal.mockReset();
    showError.mockReset();
  });
  afterEach(() => http.verify());

  it('shows the lines, delivery, payment, note, pickup code and history', async () => {
    const { el } = await render();
    expect(byId(el, 'panel-buyer')?.textContent).toContain('Ángela Pérez');
    expect(byId(el, 'panel-delivery')?.textContent).toBe('Retiro en la tienda · Biblioteca · 7:30 a 9:00');
    expect(byId(el, 'panel-payment')?.textContent).toContain('Pagado');
    expect(byId(el, 'panel-status')?.textContent).toContain('Preparando');
    expect(byId(el, 'panel-notes')?.textContent).toContain('Para Mateo');
    expect(byId(el, 'panel-code')?.textContent).toContain('4821');
    expect(el.textContent).toContain('Polo');
    expect(byId(el, 'panel-history')?.textContent).toContain('Recibido');
  });

  it('lists the ticket codes of a digital order and shows no pickup code (STO-001-S10)', async () => {
    const { el } = await render({
      ...order,
      status: 'DELIVERED',
      deliveryMethod: 'DIGITAL',
      pickupCode: null,
      actions: { forward: null, undo: null, cancel: false },
      items: [
        {
          id: 'i1',
          quantity: 2,
          unitPrice: 5,
          variantLabel: 'Única',
          product: { name: 'Entrada E2E', fulfillment: 'DIGITAL', eventAt: '2026-12-20T19:00:00.000Z' },
          tickets: [{ id: 't1', code: 'K7P2X9QM' }, { id: 't2', code: 'AB23CD45' }],
        },
      ],
    });
    expect(byId(el, 'panel-code')).toBeNull();
    expect(byId(el, 'panel-delivery')?.textContent).toContain('Digital · ');
    expect(Array.from(el.querySelectorAll('[data-testid="ticket-code-value"]')).map((c) => c.textContent)).toEqual(['K7P2X9QM', 'AB23CD45']);
    expect(byId(el, 'action-forward')).toBeNull();
    expect(byId(el, 'action-undo')).toBeNull();
    expect(byId(el, 'action-cancel')).toBeNull();
  });

  it('shows who it is for and the delivery of a classroom order, and the classroom hand-over action (S17)', async () => {
    const { el } = await render({
      ...order,
      status: 'READY',
      deliveryMethod: 'CLASSROOM',
      studentName: 'Ana',
      studentLastName: 'Pérez',
      classGroupName: '7°A E2E',
      actions: { forward: 'DELIVERED', undo: 'PROCESSING', cancel: true },
    });
    expect(byId(el, 'panel-for')?.textContent).toBe('Ana Pérez · 7°A E2E');
    expect(byId(el, 'panel-delivery')?.textContent).toBe('En su salón · 7°A E2E');
    expect(byId(el, 'action-forward')?.textContent?.trim()).toBe('Marcar entregado en el salón');
  });

  it('words an unpaid family-account order as its pending charge, and Pagado once paid (S09)', async () => {
    const unpaid = await render({ ...order, paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PENDING' });
    expect(byId(unpaid.el, 'panel-payment')?.textContent).toContain('Cargo pendiente en cuenta familiar');
    expect(byId(unpaid.el, 'panel-method')?.textContent).toContain('Cuenta familiar');
    http.verify();
    TestBed.resetTestingModule();
    const paid = await render({ ...order, paymentMethod: 'FAMILY_ACCOUNT', paymentStatus: 'PAID' });
    expect(byId(paid.el, 'panel-payment')?.textContent).toContain('Pagado');
  });

  it('own purchase and an order from before S08 read differently in "Para" (S17)', async () => {
    const own = await render({ ...order, forSelf: true });
    expect(byId(own.el, 'panel-for')?.textContent).toBe('Para sí');
    http.verify();
    TestBed.resetTestingModule();
    const old = await render({ ...order, forSelf: false });
    expect(byId(old.el, 'panel-for')?.textContent).toBe('—');
  });

  it('offers Imprimir etiqueta only when it knows the school, and opens the label (S18)', async () => {
    const { el } = await render();
    expect(byId(el, 'action-label')).toBeNull();
    http.verify();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideI18n(), 
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Modal, useValue: { open: openModal } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(StoreOrderPanel);
    fixture.componentRef.setInput('orderId', 'o1');
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/orders/o1').flush({ ...order, status: 'CANCELLED', actions: null });
    await fixture.whenStable();
    fixture.detectChanges();
    const button = byId(fixture.nativeElement, 'action-label');
    expect(button?.textContent).toContain('Imprimir etiqueta');
    button!.click();
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's1', 'pedidos', 'o1', 'etiqueta']);
  });

  it('offers the forward step, Deshacer and Cancelar pedido, and moves forward with the API', async () => {
    const { fixture, el, changed } = await render();
    expect(byId(el, 'action-forward')?.textContent?.trim()).toBe('Marcar listo');
    expect(byId(el, 'action-undo')?.textContent?.trim()).toBe('Deshacer');
    expect(byId(el, 'action-cancel')?.textContent?.trim()).toBe('Cancelar pedido');
    byId(el, 'action-forward')!.click();
    const req = http.expectOne('/api/v1/store/admin/orders/status');
    expect(req.request.body).toEqual({ orderId: 'o1', status: 'READY' });
    req.flush({ ...order, status: 'READY' });
    await settle(fixture);
    http.expectOne('/api/v1/store/orders/o1').flush({ ...order, status: 'READY', actions: null });
    expect(changed).toHaveBeenCalled();
  });

  it('undo sends the status the API offered', async () => {
    const { fixture, el } = await render();
    byId(el, 'action-undo')!.click();
    const req = http.expectOne('/api/v1/store/admin/orders/status');
    expect(req.request.body).toEqual({ orderId: 'o1', status: 'CONFIRMED' });
    req.flush({});
    await settle(fixture);
    http.expectOne('/api/v1/store/orders/o1').flush(order);
  });

  it('cancels with the reason from the dialog, and nothing when the dialog is dismissed', async () => {
    const closed = new Subject<string | undefined>();
    openModal.mockReturnValue({ closed });
    const { fixture, el } = await render();
    byId(el, 'action-cancel')!.click();
    expect(openModal.mock.calls[0][1].data).toEqual({ numberLabel: 'T-0007', buyer: 'Ángela Pérez' });
    closed.next(undefined);
    http.expectNone('/api/v1/store/admin/orders/status');
    closed.next('Talla equivocada');
    const req = http.expectOne('/api/v1/store/admin/orders/status');
    expect(req.request.body).toEqual({ orderId: 'o1', status: 'CANCELLED', reason: 'Talla equivocada' });
    req.flush({});
    await settle(fixture);
    http.expectOne('/api/v1/store/orders/o1').flush(order);
  });

  it("shows the API's message when the step is refused", async () => {
    const { fixture, el } = await render();
    byId(el, 'action-forward')!.click();
    http
      .expectOne('/api/v1/store/admin/orders/status')
      .flush({ message: 'Cambio de estado no permitido.' }, { status: 409, statusText: 'Conflict' });
    await settle(fixture);
    http.expectOne('/api/v1/store/orders/o1').flush(order);
    expect(showError).toHaveBeenCalledWith('Cambio de estado no permitido.');
  });

  it('a delivered order past its day has no actions; the history says who and when', async () => {
    const { el } = await render({
      ...order,
      status: 'DELIVERED',
      deliveredAt: '2026-12-01T14:00:00.000Z',
      deliveredByName: 'Sofía Secretaría',
      actions: { forward: null, undo: null, cancel: false },
    });
    expect(byId(el, 'action-forward')).toBeNull();
    expect(byId(el, 'action-undo')).toBeNull();
    expect(byId(el, 'action-cancel')).toBeNull();
    expect(byId(el, 'panel-history')?.textContent).toContain('Entregado');
    expect(byId(el, 'panel-history')?.textContent).toContain('Sofía Secretaría');
  });

  describe('cancelling a delivered ticket order (STO-001-S20)', () => {
    const tickets = (voidedAt: string | null = null) => ({
      id: 'i1',
      quantity: 2,
      unitPrice: 5,
      variantLabel: 'Única',
      product: { name: 'Entrada E2E', fulfillment: 'DIGITAL', eventAt: '2026-12-20T19:00:00.000Z' },
      tickets: [{ id: 't1', code: 'K7P2X9QM', voidedAt }, { id: 't2', code: 'AB23CD45', voidedAt }],
    });
    const delivered = {
      ...order,
      status: 'DELIVERED',
      deliveryMethod: 'DIGITAL',
      pickupCode: null,
      total: 10,
      paymentMethod: 'CARD',
      paymentStatus: 'PAID',
      actions: { forward: null, undo: null, cancel: true },
      items: [tickets()],
    };

    it('offers Cancelar pedido while the API allows it, and the dialog carries the ticket copy and the refund line', async () => {
      openModal.mockReturnValue({ closed: new Subject<string | undefined>() });
      const { el } = await render(delivered);
      byId(el, 'action-cancel')!.click();
      expect(openModal.mock.calls[0][1].data).toEqual({
        numberLabel: 'T-0007',
        buyer: 'Ángela Pérez',
        tickets: true,
        refund: expect.stringContaining('a la tarjeta.'),
      });
    });

    it('a family-account order paid on the account says what becomes saldo a favor', async () => {
      openModal.mockReturnValue({ closed: new Subject<string | undefined>() });
      const { el } = await render({ ...delivered, paymentMethod: 'FAMILY_ACCOUNT', chargePaidAmount: 10 });
      byId(el, 'action-cancel')!.click();
      expect(openModal.mock.calls[0][1].data.refund).toContain('quedan como saldo a favor en la cuenta familiar.');
    });

    it('after the event the API gives no cancel, so the panel has none; voided codes show Anulada', async () => {
      const { el } = await render({
        ...delivered,
        status: 'CANCELLED',
        paymentStatus: 'REFUNDED',
        actions: { forward: null, undo: null, cancel: false },
        items: [tickets('2026-12-14T10:00:00Z')],
      });
      expect(byId(el, 'action-cancel')).toBeNull();
      expect(el.querySelectorAll('[data-testid="ticket-voided"]')).toHaveLength(2);
    });
  });
});
