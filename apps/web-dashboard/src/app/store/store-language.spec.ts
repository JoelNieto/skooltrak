import { SchoolContext } from '#/shared';
import { Toast } from '#/ui';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import { storeEn } from './i18n/store.en';
import { storeEs } from './i18n/store.es';
import CartPage from './pages/cart-page';
import Catalog from './pages/catalog';
import ProductDetail from './pages/product-detail';
import SchoolPicker from './pages/school-picker-standalone';
import StoreLayout from './pages/store-layout';
import { StoreProductPhoto } from './store-product-photo';
import { STORE_ROUTES } from './store.routes';
import { StoreTickets } from './store-tickets';
import { Storefront } from './storefront.service';

const SCHOOLS = '/api/v1/store/public/schools';
const LOOKUP = '/api/v1/store/public/schools/by-slug/norte';
const CATEGORIES = '/api/v1/store/public/categories';
const PRODUCTS = '/api/v1/store/public/products';
const PRODUCT = '/api/v1/store/public/products/p1';
const CART = '/api/v1/store/cart';
const ITEMS = '/api/v1/store/cart/items';
const OPTIONS = '/api/v1/store/checkout/options';
const REOPEN = '/api/v1/store/schools/s1/reopen-subscription';
const ME = '/api/v1/auth/me';
const SPANISH = differing(storeEs, storeEn);

const kid = (id: string, firstName: string) => ({ id, firstName, classGroupName: '7°A', deliveryMethods: ['PICKUP'] });
const options = (...children: object[]) => ({
  methods: ['CARD'],
  children,
  canBuyForMe: false,
  selfDeliveryMethods: [],
});
const storeInfo = (over: Record<string, unknown> = {}) => ({
  status: 'OPEN',
  name: 'Kiosco Norte',
  description: null,
  pickupEnabled: true,
  classroomDeliveryEnabled: true,
  cardEnabled: true,
  useSchoolBranding: true,
  reopenSubscribed: false,
  pickupLocation: 'Biblioteca',
  pickupHours: '7:30',
  pauseMessage: null,
  reopensAt: null,
  ...over,
});
const lookup = (over: Record<string, unknown> = {}, canOperate = false) => ({
  id: 's1',
  name: 'Liceo Norte',
  slug: 'norte',
  currencyCode: 'USD',
  logoUrl: null,
  canOperate,
  canBuy: true,
  store: storeInfo(over),
});
const listed = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: `Polo ${id}`,
  price: 10,
  imageUrl: null,
  fulfillment: 'PICKUP',
  sizeRange: '4–XL',
  eventAt: null,
  soldOut: false,
  lowStock: false,
  isNew: false,
  eventEnded: false,
  ...over,
});
const detail = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  name: 'Polo p1',
  price: 10,
  description: 'Algodón',
  imageUrl: null,
  fulfillment: 'PICKUP',
  eventAt: null,
  variants: [
    { id: 'v1', label: 'M', stock: 1 },
    { id: 'v2', label: 'L', stock: 4 },
  ],
  ...over,
});
const line = (id: string, studentId: string | null, firstName: string | null) => ({
  id,
  studentId,
  student: firstName ? { id: studentId, firstName } : null,
  quantity: 2,
  variant: { label: 'M', stock: 3, product: { name: `Polo ${id}`, price: 10 } },
});

describe('The store for buyers in Spanish and English (LOC-001-S14)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() };

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/store.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: ActivatedRoute, useValue: { parent: null, snapshot: {}, paramMap: of({ get: () => 'norte' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const school = TestBed.inject(SchoolContext);
    school.currentSchoolId.set('s1');
    school.currencyCode.set('USD');
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    toast.showWarning.mockReset();
    sessionStorage.clear();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element());
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const q = (id: string) => element().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const button = (label: string) =>
    [...element().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent?.replace(/\s+/g, ' ').trim()) === label,
    ) as HTMLButtonElement;
  const settle = (answers: Record<string, unknown> = {}) => serve(fixture, answers);
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
  };
  /** Lets effects run after a switch without answering anything. */
  const turn = async () => {
    fixture.detectChanges();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  async function render(
    component: Type<unknown>,
    answers: Record<string, unknown>,
    inputs: Record<string, unknown> = {},
  ) {
    const created = TestBed.createComponent(component);
    fixture = created;
    for (const [name, value] of Object.entries(inputs)) created.componentRef.setInput(name, value);
    await settle(answers);
  }

  const paused = (on: boolean) =>
    TestBed.inject(Storefront).info.set(storeInfo({ status: on ? 'PAUSED' : 'OPEN' }) as never);

  describe('the school picker', () => {
    const answers = {
      [SCHOOLS]: [{ id: 's1', name: 'Liceo Norte', slug: 'norte', currencyCode: 'USD', logoUrl: null }],
    };

    it.each([
      ['es', ['Tiendas escolares', 'Elige una escuela para ver sus productos.', 'Tema', 'Claro', 'Oscuro', 'Sistema']],
      ['en', ['School stores', 'Choose a school to see its products.', 'Theme', 'Light', 'Dark', 'System']],
    ] as const)('lists the schools (%s)', async (language, texts) => {
      await switchTo(language);
      await render(SchoolPicker, answers);
      shows(...texts, 'Liceo Norte', 'USD');
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'No hay escuelas publicadas aún.'],
      ['en', 'No schools have published a store yet.'],
    ] as const)('says there are none (%s)', async (language, text) => {
      await switchTo(language);
      await render(SchoolPicker, { [SCHOOLS]: [] });
      shows(text);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'No se pudieron cargar las escuelas.', 'Reintentar', 'No hay escuelas'],
      ['en', 'Couldn’t load the schools.', 'Try again', 'No schools'],
    ] as const)('says they could not be loaded, and retries (%s)', async (language, text, retry, none) => {
      await switchTo(language);
      await render(SchoolPicker, { [SCHOOLS]: new Failure() });
      shows(text, retry);
      expect(screen()).not.toContain(none);
      button(retry).click();
      await settle(answers);
      shows('Liceo Norte');
    });

    it('gives the API’s reason for a refusal, without a retry, and ours after a switch', async () => {
      await render(SchoolPicker, { [SCHOOLS]: new Failure(403, { message: 'Organización requerida.' }) });
      shows('Organización requerida.');
      expect(button('Reintentar')).toBeUndefined();
      await switchTo('en');
      await turn();
      shows('Couldn’t load the schools.');
    });
  });

  describe('the store’s frame', () => {
    const answers = (
      over: Record<string, unknown> = {},
      children: object[] = [kid('ana', 'Ana')],
      canOperate = false,
    ) => ({
      [ME]: {},
      [LOOKUP]: lookup(over, canOperate),
      [CART]: [line('c1', 'ana', 'Ana')],
      [OPTIONS]: options(...children),
    });

    it.each([
      [
        'es',
        [
          'Inicio',
          'Tiendas',
          'Retiro en Biblioteca · 7:30',
          'En su salón',
          'Pago con tarjeta',
          'Mis pedidos',
          'Carrito',
          'Comprando para Ana',
        ],
      ],
      [
        'en',
        [
          'Home',
          'Stores',
          'Pickup at Biblioteca · 7:30',
          'To their classroom',
          'Card payment',
          'My orders',
          'Cart',
          'Buying for Ana',
        ],
      ],
    ] as const)('reads the header, with the names as written (%s)', async (language, texts) => {
      await switchTo(language);
      await render(StoreLayout, answers());
      shows(...texts, 'Kiosco Norte', 'Liceo Norte');
      if (language === 'en') inEnglish();
    });

    it('offers several children and "for me" in the reader’s language, keeping the choice across a switch', async () => {
      await render(StoreLayout, {
        ...answers(),
        [OPTIONS]: { ...options(kid('ana', 'Ana'), kid('beto', 'Beto')), canBuyForMe: true },
      });
      shows('Comprando para:', 'Para mí');
      q('buying-for-Beto')?.click();
      await switchTo('en');
      await turn();
      shows('Buying for:', 'For me');
      expect(q('buying-for-Beto')?.getAttribute('aria-checked')).toBe('true');
      inEnglish();
      expect(http.match(() => true)).toEqual([]);
    });

    it.each([
      ['es', 'En pausa hasta el 8 ene', 'Avisarme cuando abra', 'Te avisaremos cuando abra', 'Cancelar aviso'],
      ['en', 'Paused until Jan 8', 'Tell me when it opens', 'We’ll tell you when it opens', 'Cancel notice'],
    ] as const)(
      'reads a paused store and its reopen notice (%s)',
      async (language, until, notify, willNotify, cancel) => {
        await switchTo(language);
        await render(
          StoreLayout,
          answers({ status: 'PAUSED', reopensAt: '2027-01-08T12:00:00Z', pauseMessage: 'Inventario' }),
        );
        shows(until, notify, 'Inventario');
        if (language === 'en') inEnglish();
        button(notify).click();
        await settle({ [REOPEN]: { subscribed: true }, [OPTIONS]: options() });
        shows(willNotify, cancel);
        if (language === 'en') inEnglish();
      },
    );

    it.each([
      ['es', 'En pausa', 'No pudimos guardar tu aviso.'],
      ['en', 'Paused', 'We couldn’t save your notice.'],
    ] as const)('says the notice could not be saved (%s)', async (language, label, failed) => {
      await switchTo(language);
      await render(StoreLayout, answers({ status: 'PAUSED' }));
      shows(label);
      q('reopen-subscribe')?.click();
      await settle({ [REOPEN]: new Failure() });
      expect(toast.showError).toHaveBeenCalledWith(failed);
    });

    it.each([
      ['es', 'Borrador · las familias aún no la ven', 'Más acciones'],
      ['en', 'Draft · families can’t see it yet', 'More actions'],
    ] as const)('reads a draft for who may preview it (%s)', async (language, draft, more) => {
      await switchTo(language);
      await render(StoreLayout, answers({ status: 'DRAFT' }, [], true));
      shows(draft, more);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'Esta tienda no está disponible.', 'Si crees que es un error, consulta con el colegio.'],
      ['en', 'This store isn’t available.', 'If you think this is a mistake, ask the school.'],
    ] as const)('says a refused store isn’t available, with no retry (%s)', async (language, title, text) => {
      await switchTo(language);
      await render(StoreLayout, { ...answers(), [LOOKUP]: new Failure(404, { message: 'x' }) });
      shows(title, text);
      expect(q('store-load-error')).toBeNull();
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'No se pudo cargar la tienda.', 'Reintentar', 'no está disponible'],
      ['en', 'Couldn’t load the store.', 'Try again', 'isn’t available'],
    ] as const)('says the store could not be loaded, and retries (%s)', async (language, text, retry, unavailable) => {
      await switchTo(language);
      await render(StoreLayout, { ...answers(), [LOOKUP]: new Failure() });
      shows(text, retry);
      expect(screen()).not.toContain(unavailable);
      if (language === 'en') inEnglish();
      button(retry).click();
      await settle(answers());
      shows('Kiosco Norte');
      expect(q('store-load-error')).toBeNull();
    });
  });

  describe('the catalog', () => {
    const answers = {
      [CATEGORIES]: [{ id: 'c1', name: 'Uniformes' }],
      [PRODUCTS]: [
        listed('uno', { isNew: true }),
        listed('dos', { lowStock: true }),
        listed('tres', { soldOut: true }),
        listed('cuatro', { fulfillment: 'DIGITAL', eventAt: '2027-03-10T15:00:00Z', eventEnded: true }),
      ],
    };

    it.each([
      [
        'es',
        [
          'Buscar productos...',
          'Todos',
          'Tallas 4–XL',
          'Nuevo',
          'Pocas unidades',
          'Agotado',
          'Entrada digital',
          'Evento finalizado',
        ],
      ],
      [
        'en',
        [
          'Search products...',
          'All',
          'Sizes 4–XL',
          'New',
          'Only a few left',
          'Sold out',
          'Digital ticket',
          'Event over',
        ],
      ],
    ] as const)('reads the products, with names and categories as written (%s)', async (language, texts) => {
      await switchTo(language);
      await render(Catalog, answers);
      shows(...texts, 'Uniformes', 'Polo uno', '$10.00');
      if (language === 'en') inEnglish();
    });

    it('keeps the search and the category across a switch, and asks for nothing', async () => {
      await render(Catalog, answers);
      button('Uniformes').click();
      await settle(answers);
      await switchTo('en');
      await turn();
      expect(button('Uniformes').getAttribute('aria-pressed')).toBe('true');
      shows('Sold out');
      expect(http.match(() => true)).toEqual([]);
    });

    it.each([
      ['es', 'Aún no hay productos en esta tienda.', 'No hay productos que coincidan.'],
      ['en', 'There are no products in this store yet.', 'No products match.'],
    ] as const)('tells an empty store from no matches (%s)', async (language, none, noMatches) => {
      await switchTo(language);
      const empty = { [CATEGORIES]: [{ id: 'c1', name: 'Uniformes' }], [PRODUCTS]: [] };
      await render(Catalog, empty);
      shows(none);
      if (language === 'en') inEnglish();
      button('Uniformes').click();
      await settle(empty);
      shows(noMatches);
      if (language === 'en') inEnglish();
    });

    it.each([
      [
        'es',
        'No se pudieron cargar los productos.',
        'No se pudieron cargar las categorías.',
        'Reintentar',
        'Aún no hay',
      ],
      ['en', 'Couldn’t load the products.', 'Couldn’t load the categories.', 'Try again', 'no products'],
    ] as const)(
      'says what could not be loaded, and retries (%s)',
      async (language, products, categories, retry, none) => {
        await switchTo(language);
        await render(Catalog, { [CATEGORIES]: new Failure(), [PRODUCTS]: new Failure() });
        shows(products, categories, retry);
        expect(screen()).not.toContain(none);
        if (language === 'en') inEnglish();
        for (const b of element().querySelectorAll('button')) if (b.textContent?.includes(retry)) b.click();
        await settle(answers);
        shows('Polo uno', 'Uniformes');
      },
    );

    it.each([
      ['es', 'Elige una escuela en', 'la lista de tiendas', 'para ver productos.'],
      ['en', 'Choose a school in', 'the list of stores', 'to see products.'],
    ] as const)('asks for a school (%s)', async (language, ...texts) => {
      await switchTo(language);
      TestBed.inject(SchoolContext).currentSchoolId.set(null);
      await render(Catalog, {});
      shows(...texts);
      if (language === 'en') inEnglish();
    });
  });

  describe('a product', () => {
    const inputs = { id: 'p1' };

    it.each([
      ['es', ['Volver', 'Comprar', 'Talla', 'Quedan 1 en talla M.', 'Cantidad', 'Menos', 'Más', 'Agregar al carrito']],
      ['en', ['Back', 'Buy', 'Size', 'Only 1 left in size M.', 'Quantity', 'Less', 'More', 'Add to cart']],
    ] as const)('reads a product, with what the school wrote as written (%s)', async (language, texts) => {
      await switchTo(language);
      await render(ProductDetail, { [PRODUCT]: detail() }, inputs);
      shows(...texts, 'Polo p1', 'Algodón', '$10.00');
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'Entrada digital', 'Quedan 4 entradas.'],
      ['en', 'Digital ticket', 'Only 4 tickets left.'],
    ] as const)('reads a ticket (%s)', async (language, badge, note) => {
      await switchTo(language);
      const ticket = detail({
        fulfillment: 'DIGITAL',
        eventAt: '2099-03-10T15:00:00Z',
        variants: [{ id: 'v1', label: 'Única', stock: 4 }],
      });
      await render(ProductDetail, { [PRODUCT]: ticket }, inputs);
      shows(badge, note);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'Agotado', 'Evento finalizado'],
      ['en', 'Sold out', 'Event over'],
    ] as const)('says sold out and event over (%s)', async (language, soldOut, over) => {
      await switchTo(language);
      await render(ProductDetail, { [PRODUCT]: detail({ variants: [{ id: 'v1', label: 'M', stock: 0 }] }) }, inputs);
      shows(soldOut);
      if (language === 'en') inEnglish();
      fixture.componentRef.setInput('id', 'p2');
      await settle({
        '/api/v1/store/public/products/p2': detail({
          id: 'p2',
          fulfillment: 'DIGITAL',
          eventAt: '2020-01-01T00:00:00Z',
        }),
      });
      shows(over);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'Producto no encontrado.', 'No se pudo cargar el producto.', 'Reintentar'],
      ['en', 'Product not found.', 'Couldn’t load the product.', 'Try again'],
    ] as const)(
      'tells a product that is missing from one that failed (%s)',
      async (language, missing, failed, retry) => {
        await switchTo(language);
        await render(ProductDetail, { [PRODUCT]: new Failure() }, inputs);
        shows(failed, retry);
        expect(screen()).not.toContain(missing);
        if (language === 'en') inEnglish();
        button(retry).click();
        await settle({ [PRODUCT]: new Failure(404, { message: 'x' }) });
        shows(missing);
        expect(button(retry)).toBeUndefined();
        if (language === 'en') inEnglish();
      },
    );

    it('keeps the size and quantity across a switch, and adds only on a click', async () => {
      await render(ProductDetail, { [PRODUCT]: detail() }, inputs);
      q('size-L')?.click();
      await settle();
      q('qty-plus')?.click();
      await switchTo('en');
      await turn();
      expect(q('size-L')?.getAttribute('aria-checked')).toBe('true');
      expect(q('qty')?.textContent).toBe('2');
      expect(http.match(() => true)).toEqual([]);

      q('add-to-cart')?.click();
      fixture.detectChanges();
      const sent = http.expectOne(ITEMS);
      expect(sent.request.headers.get('Accept-Language')).toBe('en');
      sent.flush({});
      await settle({ [CART]: [], [OPTIONS]: options() });
      expect(toast.showSuccess).toHaveBeenCalledWith('Added to cart');
    });

    it.each([
      ['es', 'Stock insuficiente para: Polo (M)', 'en', 'We couldn’t add it to your cart.'],
      ['en', 'Not enough stock for: Polo (M)', 'es', 'No pudimos agregar al carrito.'],
    ] as const)('shows the API’s reason (%s), then ours after a switch', async (language, reason, next, ours) => {
      await switchTo(language);
      await render(ProductDetail, { [PRODUCT]: detail() }, inputs);
      q('add-to-cart')?.click();
      await settle({ [ITEMS]: new Failure(409, { message: reason }), [OPTIONS]: options(), [CART]: [] });
      expect(q('add-error')?.textContent?.trim()).toBe(reason);
      await switchTo(next);
      await turn();
      expect(q('add-error')?.textContent?.trim()).toBe(ours);
    });
  });

  describe('the cart', () => {
    const answers = {
      [CART]: [line('c1', 'ana', 'Ana'), line('c2', null, null)],
      [OPTIONS]: { ...options(kid('ana', 'Ana')), canBuyForMe: true },
    };

    it.each([
      [
        'es',
        [
          'Carrito',
          'Para Ana',
          'Para mí',
          'Talla: M',
          '$10.00 c/u',
          'Para',
          'Quitar una unidad',
          'Agregar una unidad',
          'Quitar',
          'Total',
          'Continuar',
          'Seguir comprando',
          'Vaciar carrito',
        ],
      ],
      [
        'en',
        [
          'Cart',
          'For Ana',
          'For me',
          'Size: M',
          '$10.00 each',
          'For',
          'Remove one',
          'Add one',
          'Remove',
          'Total',
          'Continue',
          'Keep shopping',
          'Empty cart',
        ],
      ],
    ] as const)('reads the lines (%s)', async (language, texts) => {
      await switchTo(language);
      await render(CartPage, answers);
      shows(...texts, 'Polo c1', '$40.00');
      if (language === 'en') inEnglish();
    });

    it('keeps the lines across a switch, and writes nothing', async () => {
      await render(CartPage, answers);
      await switchTo('en');
      await turn();
      shows('Polo c1', 'For me', '$40.00');
      expect(http.match(() => true)).toEqual([]);
      inEnglish();
    });

    it.each([
      ['es', 'Tu carrito está vacío.', 'Seguir comprando'],
      ['en', 'Your cart is empty.', 'Keep shopping'],
    ] as const)('says it is empty (%s)', async (language, empty, keep) => {
      await switchTo(language);
      await render(CartPage, { [CART]: [], [OPTIONS]: options() });
      shows(empty, keep);
      if (language === 'en') inEnglish();
    });

    it.each([
      ['es', 'No se pudo cargar tu carrito.', 'Reintentar', 'vacío'],
      ['en', 'Couldn’t load your cart.', 'Try again', 'is empty'],
    ] as const)(
      'says it could not be loaded, not that it is empty, and retries (%s)',
      async (language, failed, retry, empty) => {
        await switchTo(language);
        await render(CartPage, { [CART]: new Failure(), [OPTIONS]: options() });
        shows(failed, retry);
        expect(screen()).not.toContain(empty);
        if (language === 'en') inEnglish();
        button(retry).click();
        await settle(answers);
        shows('Polo c1');
      },
    );

    it.each([
      ['es', 'Tienda no disponible.'],
      ['en', 'The store isn’t available.'],
    ] as const)('gives the reason for a refused cart, with no retry (%s)', async (language, reason) => {
      await switchTo(language);
      await render(CartPage, { [CART]: new Failure(404, { message: reason }), [OPTIONS]: options() });
      shows(reason);
      expect(element().querySelector('button')).toBeNull();
    });

    it.each([
      [
        'es',
        'No se pudo actualizar el carrito.',
        'No se pudo quitar el producto.',
        'No se pudo vaciar el carrito.',
        'Agregar una unidad',
        'Quitar una unidad',
        'Quitar',
        'Vaciar carrito',
      ],
      [
        'en',
        'Couldn’t update your cart.',
        'Couldn’t remove the product.',
        'Couldn’t empty your cart.',
        'Add one',
        'Remove one',
        'Remove',
        'Empty cart',
      ],
    ] as const)(
      'words the failed actions plainly (%s)',
      async (language, update, remove, clear, plus, minus, removeButton, clearButton) => {
        await switchTo(language);
        await render(CartPage, answers);
        button(plus).click();
        button(plus).click();
        await settle({ [ITEMS]: new Failure(0) });
        expect(toast.showError).toHaveBeenLastCalledWith(update);
        button(minus).click();
        await settle({ [ITEMS]: new Failure(400, { message: ['one', 'two'] }) });
        expect(toast.showError).toHaveBeenLastCalledWith('one');
        button(removeButton).click();
        await settle({ [`${ITEMS}/c1`]: new Failure(0) });
        expect(toast.showError).toHaveBeenLastCalledWith(remove);
        button(clearButton).click();
        await settle({ '/api/v1/store/cart/clear': new Failure(0) });
        expect(toast.showError).toHaveBeenLastCalledWith(clear);
      },
    );

    it.each([
      ['es', 'Stock insuficiente', 'Agregar una unidad'],
      ['en', 'Not enough stock', 'Add one'],
    ] as const)('warns past the stock without writing (%s)', async (language, warning, plus) => {
      await switchTo(language);
      await render(CartPage, { ...answers, [CART]: [{ ...line('c1', 'ana', 'Ana'), quantity: 3 }] });
      button(plus).click();
      expect(toast.showWarning).toHaveBeenCalledWith(warning);
      expect(http.match(() => true)).toEqual([]);
    });

    it('keeps the lines when asking again fails', async () => {
      await speakEnglish();
      await render(CartPage, answers);
      button('Empty cart').click();
      await settle({ '/api/v1/store/cart/clear': true, [CART]: new Failure() });
      shows('Polo c1', 'Couldn’t load your cart.', '$40.00');
      inEnglish();
    });

    it('follows a pause', async () => {
      await render(CartPage, answers);
      paused(true);
      await turn();
      expect((q('cart-continue') as HTMLButtonElement).disabled).toBe(true);
    });
  });

  describe('parts shared with the administration', () => {
    const items = [{ id: 'i1', product: null, tickets: [{ id: 't1', code: 'K7P2', voidedAt: '2026-01-01' }] }];

    it('stay Spanish for an English reader unless a translated screen asks', async () => {
      await speakEnglish();
      await render(StoreTickets, {}, { items });
      shows('Códigos de las entradas', 'Entrada', 'Anulada');
      fixture.componentRef.setInput('translated', true);
      await turn();
      shows('Ticket codes', 'Ticket', 'Voided', 'K7P2');
      inEnglish();

      await render(StoreProductPhoto, {}, { alt: 'Polo' });
      shows('Sin foto: Polo');
      fixture.componentRef.setInput('translated', true);
      await turn();
      shows('No photo: Polo');
    });
  });

  it('names the tabs of every buyer route', async () => {
    const all = [
      DASHBOARD_ROUTES.flatMap((r) => r.children ?? [])
        .find((r) => r.path === 'store')
        ?.children?.find((r) => r.path === ''),
      ...(STORE_ROUTES[0].children ?? []).filter((r) => r.path !== 'admin'),
    ];
    const i18n = TestBed.inject(I18n);
    const titles = () => all.map((r) => i18n.t(r?.data?.['titleKey']));

    expect(titles()).toEqual([
      'Tiendas escolares',
      'Tienda',
      'Producto',
      'Carrito',
      'Confirmar pedido',
      'Pedido recibido',
      'Mis pedidos',
      'Pedido',
    ]);
    await speakEnglish();
    expect(titles()).toEqual([
      'School stores',
      'Store',
      'Product',
      'Cart',
      'Checkout',
      'Order placed',
      'My orders',
      'Order',
    ]);
  });
});
