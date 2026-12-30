import { StoreBySlug, StoreCartLine, StoreCheckoutOptionsData } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { Connectivity } from '../core/connectivity';
import { Haptics } from '../core/haptics';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { BuyingFor } from './buying-for';
import { StoreCart } from './store-cart';
import { StoreCartPage } from './store-cart-page';
import { StoreConfirmation } from './store-confirmation';
import { StoreOrderPage } from './store-order';
import { StoreProductPage } from './store-product';
import { cartLine, checkoutOptions, order, product, settle, storeBySlug } from './store-testing';

const API = '/api/v1/store';
const BY_SLUG = `${API}/public/schools/by-slug/colegio-e2e`;
const CART = `${API}/cart`;
const OPTIONS = `${API}/checkout/options`;
const ITEMS = `${API}/cart/items`;
const CHECKOUT = `${API}/checkout`;
const PAY = `${API}/payments/process`;

const beto = (patch: Partial<StoreCartLine> = {}) => cartLine({ id: 'l2', studentId: 'beto', student: { id: 'beto', firstName: 'Beto' }, ...patch });

describe('Buying in the family app (STO-001-S12)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<unknown>;
  const offline = signal(false);
  const signedOut = new Subject<void>();
  const haptics = { success: vi.fn(), error: vi.fn(), selection: vi.fn() };
  let navigate: ReturnType<typeof vi.spyOn>;

  function configure(): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Connectivity, useValue: { offline } },
        { provide: Session, useValue: { signedOut } },
        { provide: Haptics, useValue: haptics },
        { provide: MySchools, useValue: { active: signal({ organizationId: 'org-1' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  }

  async function render<T>(screen: Type<T>, inputs: Record<string, string>): Promise<HTMLElement> {
    configure();
    fixture = TestBed.createComponent(screen);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }
  const flush = async (url: string, body: unknown) => {
    http.expectOne((r) => r.url === url).flush(body as object);
    await settle();
  };
  const fail = async (url: string, status: number, message = '') => {
    http.expectOne((r) => r.url === url).flush({ message }, { status, statusText: 'Error' });
    await settle();
  };
  const drop = async (url: string) => {
    http.expectOne((r) => r.url === url).error(new ProgressEvent('error'));
    await settle();
  };
  const byId = <E extends HTMLElement = HTMLButtonElement>(el: HTMLElement, id: string) => el.querySelector<E>(`[data-testid="${id}"]`);
  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();
  const click = async (el: HTMLElement, id: string) => {
    byId(el, id)!.click();
    await settle();
  };

  beforeEach(() => {
    offline.set(false);
    Object.values(haptics).forEach((h) => h.mockClear());
  });
  afterEach(() => vi.restoreAllMocks());

  describe('who it is for', () => {
    async function open(schoolId: string, options = checkoutOptions()): Promise<BuyingFor> {
      TestBed.inject(StoreCart).open(schoolId);
      await settle();
      await flush(CART, []);
      await flush(OPTIONS, options);
      return TestBed.inject(BuyingFor);
    }

    it('@FR-STO-001.16 starts with the first child and keeps the choice per school until sign-out', async () => {
      configure();
      const buying = await open('sch-1');
      expect(buying.studentId()).toBe('ana');
      buying.choose('beto');
      expect(buying.studentId()).toBe('beto');
      await open('sch-2');
      expect(buying.studentId()).toBe('ana');
      await open('sch-1');
      expect(buying.studentId()).toBe('beto');
      signedOut.next();
      await settle();
      expect(buying.studentId()).toBeNull();
      await open('sch-1');
      expect(buying.studentId()).toBe('ana');
    });

    it('falls back to the first child when the chosen one can’t buy any more', async () => {
      configure();
      const buying = await open('sch-1');
      buying.choose('beto');
      TestBed.inject(StoreCart).reload();
      await settle();
      await flush(CART, []);
      await flush(OPTIONS, checkoutOptions({ children: [checkoutOptions().children[0]] }));
      expect(buying.studentId()).toBe('ana');
    });
  });

  describe('adding a product', () => {
    async function page(options = checkoutOptions(), lines: StoreCartLine[] = [], body = product({})): Promise<HTMLElement> {
      const el = await render(StoreProductPage, { slug: 'colegio-e2e', productId: 'p1' });
      await flush(BY_SLUG, storeBySlug());
      await flush(`${API}/public/products/p1`, body);
      await flush(CART, lines);
      await flush(OPTIONS, options);
      return el;
    }
    const chips = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[data-testid="buying-for-child"]')];

    it('@FR-STO-001.16 adds for the chosen child, says so and updates the count', async () => {
      const el = await page();
      expect(chips(el).map((c) => [text(c), c.getAttribute('aria-checked')])).toEqual([
        ['Ana', 'true'],
        ['Beto', 'false'],
      ]);
      chips(el)[1].click();
      await settle();
      expect(haptics.selection).toHaveBeenCalledTimes(1);
      await click(el, 'quantity-more');
      await click(el, 'add-to-cart');
      const add = http.expectOne(ITEMS);
      expect(add.request.body).toEqual({ variantId: 'v-m', quantity: 2, studentId: 'beto' });
      expect(byId(el, 'add-to-cart')!.disabled).toBe(true);
      add.flush(beto({ quantity: 2 }));
      await settle();
      await flush(CART, [beto({ quantity: 2 })]);
      await flush(OPTIONS, checkoutOptions());
      expect(text(byId(el, 'added'))).toContain('Añadido al carrito');
      expect(byId(el, 'view-cart')?.getAttribute('href')).toBe('/store/colegio-e2e/cart');
      expect(text(byId(el, 'cart-count'))).toBe('2');
      expect(byId(el, 'cart-link')?.getAttribute('aria-label')).toBe('Carrito, 2 artículos');
      expect(haptics.success).toHaveBeenCalledTimes(1);
    });

    it('goes from 1 up to the stock', async () => {
      const el = await page();
      expect(byId(el, 'quantity-less')!.disabled).toBe(true);
      await click(el, 'quantity-more');
      await click(el, 'quantity-more');
      expect(text(byId(el, 'quantity'))).toBe('3');
      expect(byId(el, 'quantity-more')!.disabled).toBe(true);
    });

    it('shows the API’s refusal', async () => {
      const el = await page();
      await click(el, 'add-to-cart');
      await fail(ITEMS, 409, 'Stock insuficiente para: Polo (M)');
      expect(text(byId(el, 'add-error'))).toContain('Stock insuficiente para: Polo (M)');
      expect(haptics.error).toHaveBeenCalledTimes(1);
    });

    it('one child reads as a sentence, with no choice', async () => {
      const el = await page(checkoutOptions({ children: [checkoutOptions().children[0]] }));
      expect(text(byId(el, 'buying-for'))).toBe('Comprando para Ana');
      expect(chips(el)).toHaveLength(0);
    });

    it('@BR-STO-001.12 with no child who can buy there is no button', async () => {
      const el = await page(checkoutOptions({ children: [] }));
      expect(text(byId(el, 'no-children'))).toBe('No tienes hijos con matrícula activa en este colegio.');
      expect(byId(el, 'buying-for')).toBeNull();
      expect(byId(el, 'add-to-cart')).toBeNull();
    });
  });

  describe('the cart', () => {
    async function page(
      lines: StoreCartLine[] = [cartLine(), beto()],
      options: StoreCheckoutOptionsData = checkoutOptions(),
      store: StoreBySlug = storeBySlug(),
    ): Promise<HTMLElement> {
      const el = await render(StoreCartPage, { slug: 'colegio-e2e' });
      await flush(BY_SLUG, store);
      await flush(CART, lines);
      await flush(OPTIONS, options);
      return el;
    }
    const titles = (el: HTMLElement) => [...el.querySelectorAll('[data-testid="cart-group"] h2')].map(text);
    const submit = (el: HTMLElement) => byId(el, 'checkout-submit')!;
    const pick = async (el: HTMLElement, id: string, index = 0) => {
      el.querySelectorAll<HTMLElement>(`[data-testid="${id}"] input`)[index].click();
      await settle();
    };

    it('groups the lines by child, with the total', async () => {
      const el = await page([beto(), cartLine({ quantity: 2 })]);
      expect(titles(el)).toEqual(['Para Ana', 'Para Beto']);
      expect(text(byId(el, 'line-total'))).toContain('25.00');
      expect(text(byId(el, 'cart-total'))).toContain('37.50');
    });

    it('@FR-STO-001.16 moves a line to another child, and the button waits for the new options', async () => {
      const el = await page();
      const select = el.querySelectorAll<HTMLSelectElement>('[data-testid="cart-move"]')[1];
      select.value = 'ana';
      select.dispatchEvent(new Event('change'));
      await settle();
      const move = http.expectOne(ITEMS);
      expect(move.request.body).toEqual({ cartItemId: 'l2', studentId: 'ana' });
      move.flush(cartLine({ quantity: 2 }));
      await settle();
      expect(submit(el).disabled).toBe(true);
      await flush(CART, [cartLine({ id: 'l2', quantity: 2 })]);
      expect(submit(el).disabled).toBe(true);
      await flush(OPTIONS, checkoutOptions());
      expect(submit(el).disabled).toBe(false);
      expect(titles(el)).toEqual(['Para Ana']);
    });

    it('a refused move leaves the line, and its control, with its child', async () => {
      const el = await page();
      const select = el.querySelectorAll<HTMLSelectElement>('[data-testid="cart-move"]')[1];
      select.value = 'ana';
      select.dispatchEvent(new Event('change'));
      await settle();
      await fail(ITEMS, 409, 'Stock insuficiente para: Polo (M)');
      await flush(CART, [cartLine(), beto()]);
      await flush(OPTIONS, checkoutOptions());
      expect(select.value).toBe('beto');
      expect(text(byId(el, 'cart-error'))).toContain('Stock insuficiente');
    });

    it('removes a line, and asks before emptying', async () => {
      const el = await page();
      await click(el, 'cart-remove');
      const remove = http.expectOne(`${ITEMS}/l1`);
      expect(remove.request.method).toBe('DELETE');
      remove.flush(true);
      await settle();
      await flush(CART, [beto()]);
      await flush(OPTIONS, checkoutOptions());
      await click(el, 'cart-clear');
      http.expectNone(`${CART}/clear`);
      await click(el, 'confirm-yes');
      const clear = http.expectOne(`${CART}/clear`);
      expect(clear.request.body).toEqual({ schoolId: 'sch-1' });
      clear.flush(true);
      await settle();
      await flush(CART, []);
      await flush(OPTIONS, checkoutOptions());
      expect(text(byId(el, 'cart-empty'))).toContain('No hay artículos en el carrito.');
    });

    it('@FR-STO-001.17 sends the delivery of each child, the note and the method', async () => {
      const el = await page();
      expect(text(byId(el, 'delivery-CLASSROOM'))).toBe('En su salón · 7°A');
      expect(text(byId(el, 'delivery-PICKUP'))).toBe('Retiro en la tienda · Biblioteca (7:30 a 9:00)');
      const note = byId<HTMLTextAreaElement>(el, 'cart-note')!;
      note.value = ' Gracias ';
      note.dispatchEvent(new Event('input'));
      expect(text(submit(el))).toBe('Pagar USD 25.00');
      await pick(el, 'method-COUNTER');
      expect(text(submit(el))).toBe('Confirmar pedido · USD 25.00');
      submit(el).click();
      submit(el).click();
      await settle();
      const sent = http.expectOne(CHECKOUT);
      expect(sent.request.body).toEqual({
        schoolId: 'sch-1',
        paymentMethod: 'COUNTER',
        notes: 'Gracias',
        deliveries: [
          { studentId: 'ana', method: 'CLASSROOM' },
          { studentId: 'beto', method: 'PICKUP' },
        ],
      });
      sent.flush({ orders: [order({ id: 'o1' }), order({ id: 'o2' })] });
      await settle();
      http.expectNone(PAY);
      expect(navigate).toHaveBeenCalledWith(['/store', 'colegio-e2e', 'confirmation'], {
        queryParams: { ids: 'o1,o2' },
        replaceUrl: true,
      });
      expect(haptics.success).toHaveBeenCalledTimes(1);
    });

    it('sends the pickup picked over the classroom default', async () => {
      const el = await page([cartLine()]);
      await pick(el, 'delivery-PICKUP');
      await click(el, 'checkout-submit');
      expect(http.expectOne(CHECKOUT).request.body.deliveries).toEqual([{ studentId: 'ana', method: 'PICKUP' }]);
    });

    it('@BR-STO-001.13 a child nobody can deliver to blocks the button', async () => {
      const [ana, b] = checkoutOptions().children;
      const el = await page([cartLine(), beto()], checkoutOptions({ children: [ana, { ...b, deliveryMethods: [] }] }));
      expect(text(byId(el, 'delivery-blocked'))).toBe('Retiro en la tienda no está disponible para Beto');
      expect(submit(el).disabled).toBe(true);
    });

    it('@BR-STO-001.17 tickets take no delivery, and one whose event passed blocks the button', async () => {
      const next = cartLine({}, { fulfillment: 'DIGITAL', eventAt: '2099-01-10T19:00:00Z' });
      const el = await page([next], checkoutOptions({ methods: ['CARD'], hasDigital: true }));
      expect(byId(el, 'delivery')).toBeNull();
      expect(text(byId(el, 'delivery-digital'))).toContain('Entrega digital: verás los códigos al confirmar.');
      expect(submit(el).disabled).toBe(false);
      TestBed.inject(StoreCart).reload();
      await settle();
      await flush(CART, [cartLine({}, { fulfillment: 'DIGITAL', eventAt: '2020-01-10T19:00:00Z' })]);
      await flush(OPTIONS, checkoutOptions({ methods: ['CARD'], hasDigital: true }));
      expect(byId(el, 'badge-event-ended')).not.toBeNull();
      expect(submit(el).disabled).toBe(true);
    });

    it('@BR-STO-001.14 offers the API’s methods in its order, the family account first', async () => {
      const el = await page([cartLine()], checkoutOptions({ methods: ['FAMILY_ACCOUNT', 'CARD'] }));
      const methods = [...el.querySelectorAll('[data-testid^="method-"]')];
      expect(methods.map((m) => m.getAttribute('data-testid'))).toEqual(['method-FAMILY_ACCOUNT', 'method-CARD']);
      expect(text(methods[0])).toContain('Cargar a mi cuenta familiar');
      expect(methods[0].querySelector('input')?.checked).toBe(true);
    });

    it.each([
      [false, 'No hay un método de pago disponible para ti en esta tienda.'],
      [true, 'Las entradas digitales se pagan con tarjeta o cuenta familiar.'],
    ])('says why there is no method (tickets: %s) and why not the family account', async (hasDigital, why) => {
      const el = await page([cartLine()], checkoutOptions({ methods: [], hasDigital, familyAccountUnavailable: 'Ana no tiene cuenta.' }));
      expect(text(byId(el, 'no-methods'))).toBe(why);
      expect(text(byId(el, 'family-unavailable'))).toBe('Ana no tiene cuenta.');
      expect(submit(el).disabled).toBe(true);
    });

    it('@FR-STO-001.20 while paused, lines can only go', async () => {
      const el = await page([cartLine()], checkoutOptions(), storeBySlug({ status: 'PAUSED' }));
      expect(byId(el, 'store-paused')).not.toBeNull();
      expect(byId(el, 'cart-remove')!.disabled).toBe(false);
      expect(byId(el, 'quantity-more')!.disabled).toBe(true);
      expect(byId<HTMLSelectElement>(el, 'cart-move')!.disabled).toBe(true);
      expect(submit(el).disabled).toBe(true);
    });

    it('offline, nothing can change, and a cart that never loaded says so', async () => {
      const el = await page();
      offline.set(true);
      await settle();
      for (const id of ['quantity-more', 'cart-remove', 'cart-clear', 'checkout-submit']) expect(byId(el, id)!.disabled).toBe(true);
      expect(byId(el, 'offline-note')).not.toBeNull();
      TestBed.inject(StoreCart).reload();
      await settle();
      await drop(CART);
      await drop(OPTIONS);
      expect(text(byId(el, 'cart-failed'))).toBe('Sin conexiónReintentar');
    });

    describe('confirming', () => {
      const send = async (el: HTMLElement) => click(el, 'checkout-submit');
      const placed = (...ids: string[]) => ({ orders: ids.map((id) => order({ id, paymentMethod: 'CARD' })) });

      it('@BR-STO-001.19 pays all the orders at once by card', async () => {
        const el = await page();
        await send(el);
        await flush(CHECKOUT, placed('o1', 'o2'));
        const pay = http.expectOne(PAY);
        expect(pay.request.body).toEqual({ orderIds: ['o1', 'o2'], simulateSuccess: true });
        pay.flush({ orders: ['o1', 'o2'].map((id) => order({ id, paymentStatus: 'PAID' })) });
        await settle();
        expect(navigate).toHaveBeenCalledWith(['/store', 'colegio-e2e', 'confirmation'], expect.objectContaining({ replaceUrl: true }));
      });

      it('a card payment that fails opens the order, or Mis pedidos with several', async () => {
        let el = await page([cartLine()]);
        await send(el);
        await flush(CHECKOUT, placed('o1'));
        await flush(PAY, { orders: [order({ id: 'o1', paymentStatus: 'FAILED' })] });
        expect(navigate).toHaveBeenCalledWith(['/store', 'colegio-e2e', 'orders', 'o1'], {
          queryParams: { pago: 'fallido' },
          replaceUrl: true,
        });
        TestBed.resetTestingModule();
        el = await page();
        await send(el);
        await flush(CHECKOUT, placed('o1', 'o2'));
        await drop(PAY);
        expect(navigate).toHaveBeenCalledWith(['/store', 'colegio-e2e', 'orders'], expect.objectContaining({ replaceUrl: true }));
      });

      it('a refusal keeps the cart and reads it again', async () => {
        const el = await page();
        await send(el);
        await fail(CHECKOUT, 409, 'Stock insuficiente para: Polo (M)');
        await flush(BY_SLUG, storeBySlug());
        await flush(CART, [cartLine(), beto()]);
        await flush(OPTIONS, checkoutOptions());
        expect(text(byId(el, 'cart-error'))).toContain('Stock insuficiente para: Polo (M)');
        expect(submit(el).disabled).toBe(false);
        expect(navigate).not.toHaveBeenCalled();
      });

      it('no answer and an empty cart: the order went through, and it is never sent again', async () => {
        const el = await page();
        await send(el);
        await drop(CHECKOUT);
        await flush(CART, []);
        expect(navigate).toHaveBeenCalledWith(['/store', 'colegio-e2e', 'orders'], expect.objectContaining({ replaceUrl: true }));
        http.expectNone(CHECKOUT);
      });

      it('no answer and the cart still full: it stays, and Reintentar sends it', async () => {
        const el = await page();
        await send(el);
        await drop(CHECKOUT);
        await flush(CART, [cartLine(), beto()]);
        http.expectNone(CHECKOUT);
        await flush(CART, [cartLine(), beto()]);
        await flush(OPTIONS, checkoutOptions());
        expect(byId(el, 'checkout-unsent')).not.toBeNull();
        await click(el, 'send-again');
        // The first one had arrived after all: the second finds the cart empty.
        await fail(CHECKOUT, 403, 'El carrito está vacío.');
        await flush(CART, []);
        expect(navigate).toHaveBeenCalledWith(['/store', 'colegio-e2e', 'orders'], expect.objectContaining({ replaceUrl: true }));
      });

      it('still without connection it waits, blocked, and finds out by itself once back', async () => {
        const el = await page();
        await send(el);
        offline.set(true);
        await drop(CHECKOUT);
        await drop(CART);
        expect(byId(el, 'checkout-unknown')).not.toBeNull();
        expect(submit(el).disabled).toBe(true);
        expect(byId(el, 'cart-remove')!.disabled).toBe(true);
        offline.set(false);
        await settle();
        http.expectNone(CHECKOUT);
        await flush(CART, []);
        expect(navigate).toHaveBeenCalledWith(['/store', 'colegio-e2e', 'orders'], expect.objectContaining({ replaceUrl: true }));
      });

      it('leaving the screen still pays, and moves nobody', async () => {
        const el = await page();
        await send(el);
        fixture.destroy();
        await flush(CHECKOUT, placed('o1', 'o2'));
        await flush(PAY, { orders: ['o1', 'o2'].map((id) => order({ id, paymentStatus: 'PAID' })) });
        expect(navigate).not.toHaveBeenCalled();
      });
    });
  });

  describe('the confirmation', () => {
    async function page(...orders: ReturnType<typeof order>[]): Promise<HTMLElement> {
      const el = await render(StoreConfirmation, { slug: 'colegio-e2e', ids: orders.map((o) => o.id).join(',') });
      for (const o of orders) await flush(`${API}/orders/${o.id}`, o);
      return el;
    }

    it('@FR-STO-001.18 has a card per order, the total and what happens next', async () => {
      const pickup = { enabled: true, location: 'Biblioteca', hours: null };
      const paid = { status: 'CONFIRMED', paymentMethod: 'CARD', paymentStatus: 'PAID', pickupCode: null, pickup } as const;
      const el = await page(
        order({ ...paid, id: 'o1', numberLabel: 'T-0010', deliveryMethod: 'CLASSROOM', classGroupName: '7°A' }),
        order({ ...paid, id: 'o2', numberLabel: 'T-0011', studentName: 'Beto' }),
      );
      const cards = [...el.querySelectorAll('[data-testid="confirmed-order"]')].map(text);
      expect(cards[0]).toContain('T-0010 · Para Ana');
      expect(cards[0]).toContain('En su salón · 7°A');
      expect(cards[0]).toContain('Recibido');
      expect(cards[1]).toContain('T-0011 · Para Beto');
      expect(text(byId(el, 'confirmation-total'))).toBe('USD 25.00');
      expect([...el.querySelectorAll('[data-testid="next-steps"] p')].map(text)).toEqual([
        'Lo entregamos en su salón cuando esté listo.',
        'Pagado con tarjeta.',
        'Te avisaremos cuando esté listo para retirar en Biblioteca.',
      ]);
      expect(byId(el, 'view-statement')).toBeNull();
    });

    it('back goes to the store, never to the cart', async () => {
      const el = await page(order());
      const to = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      await click(el, 'store-back');
      expect(to).toHaveBeenCalledWith('/store/colegio-e2e', { replaceUrl: true });
    });

    it('@FR-STO-001.21 opens the statement on the web when charged to the family account', async () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      const el = await page(order({ paymentMethod: 'FAMILY_ACCOUNT', status: 'PENDING' }));
      expect(text(byId(el, 'next-steps'))).toContain('Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.');
      await click(el, 'view-statement');
      expect(open).toHaveBeenCalledWith(expect.stringContaining('/parent/finances?org=org-1'), '_blank', 'noopener');
    });
  });

  describe('an order', () => {
    async function page(patch: Parameters<typeof order>[0], inputs: Record<string, string> = {}): Promise<HTMLElement> {
      const el = await render(StoreOrderPage, { slug: 'colegio-e2e', orderId: 'o4', ...inputs });
      await flush(`${API}/orders/o4`, order(patch));
      return el;
    }
    const card = { paymentMethod: 'CARD', pickupCode: null } as const;

    it.each([
      ['a new card order', { ...card, status: 'PENDING' }, ['pay-order', 'cancel-order']],
      ['a failed one in preparation', { ...card, status: 'PROCESSING', paymentStatus: 'FAILED' }, ['pay-order']],
      ['a paid new one', { ...card, status: 'CONFIRMED', paymentStatus: 'PAID' }, ['cancel-order']],
      ['one on the family account', { status: 'PENDING', paymentMethod: 'FAMILY_ACCOUNT' }, ['view-statement', 'cancel-order']],
      ['a ready one paid at pickup', {}, []],
      ['a cancelled one', { ...card, status: 'CANCELLED' }, []],
    ] as const)('@FR-STO-001.19 %s offers what it can', async (_, patch, expected) => {
      const el = await page(patch);
      const shown = ['view-statement', 'pay-order', 'cancel-order'].filter((id) => byId(el, id));
      expect(shown).toEqual(expected);
    });

    it('@BR-STO-001.10 asks, cancels and reloads', async () => {
      const el = await page({ ...card, status: 'PENDING' });
      await click(el, 'cancel-order');
      expect(el.textContent).toContain('¿Cancelar el pedido T-0004?');
      http.expectNone(`${API}/orders/o4/cancel`);
      await click(el, 'confirm-yes');
      await flush(`${API}/orders/o4/cancel`, order({ status: 'CANCELLED' }));
      await flush(`${API}/orders/o4`, order({ ...card, status: 'CANCELLED' }));
      expect(text(byId(el, 'order-status'))).toBe('Cancelado');
      expect(byId(el, 'cancel-order')).toBeNull();
    });

    it('says when the school moved the order meanwhile, and shows where it is', async () => {
      const el = await page({ ...card, status: 'PENDING' });
      await click(el, 'cancel-order');
      await click(el, 'confirm-yes');
      await fail(`${API}/orders/o4/cancel`, 409, 'El pedido ya está en preparación.');
      await flush(`${API}/orders/o4`, order({ ...card, status: 'PROCESSING' }));
      expect(text(byId(el, 'order-error'))).toBe('El pedido ya está en preparación.');
      expect(text(byId(el, 'order-status'))).toBe('Preparando');
    });

    it('@BR-STO-001.19 explains a failed payment and pays it', async () => {
      const el = await page({ ...card, status: 'PENDING', paymentStatus: 'FAILED' }, { pago: 'fallido' });
      expect(text(byId(el, 'payment-failed'))).toContain('El pago no se completó.');
      await click(el, 'pay-order');
      const pay = http.expectOne(PAY);
      expect(pay.request.body).toEqual({ orderIds: ['o4'], simulateSuccess: true });
      pay.flush({ orders: [] });
      await settle();
      await flush(`${API}/orders/o4`, order({ ...card, status: 'CONFIRMED', paymentStatus: 'PAID' }));
      expect(text(byId(el, 'order-payment'))).toBe('Pagado');
      expect(byId(el, 'payment-failed')).toBeNull();
    });

    it('is read only offline', async () => {
      offline.set(true);
      const el = await page({ ...card, status: 'PENDING' });
      expect(byId(el, 'pay-order')!.disabled).toBe(true);
      expect(byId(el, 'cancel-order')!.disabled).toBe(true);
      expect(byId(el, 'offline-note')).not.toBeNull();
    });
  });
});
