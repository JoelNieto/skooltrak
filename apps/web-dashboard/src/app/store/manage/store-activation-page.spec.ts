import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import Auth from '../../auth/auth';
import { StoreSettingsView } from '../store-api.service';
import StoreActivationPage from './store-activation-page';

/** STO-001-S02 FR .5: the four-step activation assistant, saved on each Siguiente. */
describe('StoreActivationPage (STO-001-S02)', () => {
  // These specs wait out a 300 ms debounce, so they get more room on a loaded machine.
  vi.setConfig({ testTimeout: 15_000 });
  const view: StoreSettingsView = {
    schoolId: 's2',
    schoolName: 'Colegio E2E Anexo',
    status: 'DRAFT',
    name: 'Tienda E2EA',
    description: null,
    slug: 'colegio-e2e-anexo',
    pickupEnabled: true,
    classroomDeliveryEnabled: false,
    pickupLocation: null,
    pickupHours: null,
    cardEnabled: true,
    chargeToAccountEnabled: false,
    notifyManagers: true,
    useSchoolBranding: true,
    pauseMessage: null,
    reopensAt: null,
    openedAt: null,
    missing: ['un producto visible con inventario'],
  };
  let http: HttpTestingController;

  async function render(admin = true) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Auth, useValue: { hasPermission: (p: string) => admin || p !== 'MANAGE_STORE' } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreActivationPage);
    fixture.componentRef.setInput('schoolId', 's2');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/manage/schools/s2/settings').flush(view);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const sofia = { userId: 'u1', name: 'Sofía Secretaría', email: null, role: 'STAFF' };
  const tomas = { userId: 'u2', name: 'Tomás Docente', email: 'tomas@x.test', role: 'TEACHER' };
  /** The Encargados step asks for the managers and the people who could be added. */
  async function flushManagers(fixture: Awaited<ReturnType<typeof render>>) {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      http.match((r) => r.url.endsWith('/managers')).forEach((r) => r.flush([sofia]));
      http.match((r) => r.url.endsWith('/managers/candidates')).forEach((r) => r.flush([tomas]));
    }
    fixture.detectChanges();
  }

  const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (el: HTMLElement, label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
  function type(el: HTMLElement, selector: string, value: string) {
    const input = el.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  afterEach(() => http.verify());

  /** Lets the link check's debounce (300 ms) run. */
  const debounce = () => new Promise((resolve) => setTimeout(resolve, 350));

  async function checkLink(fixture: Awaited<ReturnType<typeof render>>, slug: string, answer: object) {
    const el = fixture.nativeElement as HTMLElement;
    type(el, '[data-testid="store-slug"]', slug);
    fixture.detectChanges();
    await debounce();
    const req = http.expectOne(
      (r) => r.url === '/api/v1/store/manage/slug-availability' && r.params.get('slug') === slug,
    );
    expect(req.request.params.get('schoolId')).toBe('s2');
    req.flush(answer);
    fixture.detectChanges();
  }

  it('walks the four steps, checking the link live and saving on each Siguiente', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="step-title"]')?.textContent).toContain('Nombre y enlace');

    // Its own current link is checked on arrival.
    await debounce();
    http.expectOne((r) => r.params.get('slug') === 'colegio-e2e-anexo').flush({ available: true });

    await checkLink(fixture, 'colegio-e2e', { available: false, reason: 'TAKEN' });
    expect(text(el)).toContain('Ese enlace ya está en uso.');
    expect(button(el, 'Siguiente').disabled).toBe(true);

    await checkLink(fixture, 'tienda-anexo', { available: true });
    expect(text(el)).toContain('Disponible');
    expect(button(el, 'Siguiente').disabled).toBe(false);

    // STO-001-S07: the branding switch is on by default, in step 1.
    const branding = el.querySelector('[data-testid="use-school-branding"]') as HTMLInputElement;
    expect(branding.checked).toBe(true);
    expect(text(el)).toContain('Usar el logo y el color de la escuela');
    branding.checked = false;
    branding.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    button(el, 'Siguiente').click();
    const first = http.expectOne('/api/v1/store/manage/schools/s2/settings');
    expect(first.request.method).toBe('PATCH');
    expect(first.request.body).toEqual({
      name: 'Tienda E2EA',
      description: '',
      useSchoolBranding: false,
      slug: 'tienda-anexo',
    });
    first.flush({ ...view, slug: 'tienda-anexo' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="step-title"]')?.textContent).toContain('Entrega y pago');
    expect(text(el)).toContain('Pagos con tarjeta');
    expect(text(el)).toContain('Pago en línea al hacer el pedido.');
    expect((el.querySelector('[data-testid="card-enabled"]') as HTMLInputElement).checked).toBe(true);
    expect(el.querySelector('[data-testid="no-online-payment"]')).toBeNull();

    type(el, '[data-testid="pickup-location"]', 'Kiosco del patio');
    type(el, '[data-testid="pickup-hours"]', '7:00 a 12:00');
    // STO-001-S09: the family-account switch is off by default, with its help text.
    const family = el.querySelector('[data-testid="charge-to-account-enabled"]') as HTMLInputElement;
    expect(family.checked).toBe(false);
    expect(text(el)).toContain('Las familias con cuenta en el colegio pagan después desde su estado de cuenta.');
    family.checked = true;
    family.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    button(el, 'Siguiente').click();
    const second = http.expectOne('/api/v1/store/manage/schools/s2/settings');
    expect(second.request.body).toEqual({ pickupLocation: 'Kiosco del patio', pickupHours: '7:00 a 12:00', pickupEnabled: true, classroomDeliveryEnabled: false, cardEnabled: true, chargeToAccountEnabled: true });
    second.flush({ ...view, slug: 'tienda-anexo', pickupLocation: 'Kiosco del patio', pickupHours: '7:00 a 12:00' });
    fixture.detectChanges();

    // STO-001-S03: Encargados, with the picker, the list and the notification switch.
    expect(el.querySelector('[data-testid="step-title"]')?.textContent).toContain('Encargados');
    await flushManagers(fixture);
    expect(text(el)).toContain('Sofía Secretaría');
    expect(text(el)).toContain('Avisar a los encargados de cada pedido nuevo');
    const optionText = Array.from(el.querySelectorAll('[data-testid="store-manager-select"] option')).map(
      (o) => o.textContent,
    );
    expect(optionText.join('|')).toContain('Tomás Docente');
    const notify = el.querySelector('[data-testid="notify-managers"]') as HTMLInputElement;
    notify.checked = false;
    notify.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    button(el, 'Siguiente').click();
    const third = http.expectOne('/api/v1/store/manage/schools/s2/settings');
    expect(third.request.body).toEqual({ notifyManagers: false });
    third.flush({ ...view, slug: 'tienda-anexo', notifyManagers: false });
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="step-title"]')?.textContent).toContain('Productos y apertura');
    expect(button(el, 'Abrir ahora').disabled).toBe(true);
    expect(text(el)).toContain('Falta: un producto visible con inventario');
  });

  it('flags an invalid link and keeps Siguiente off', async () => {
    const fixture = await render();
    await debounce();
    http.expectOne((r) => r.params.get('slug') === 'colegio-e2e-anexo').flush({ available: true });
    await checkLink(fixture, 'a', { available: false, reason: 'INVALID' });
    expect(text(fixture.nativeElement)).toContain('Enlace no válido.');
    expect(button(fixture.nativeElement, 'Siguiente').disabled).toBe(true);
  });

  it('saves as a draft and goes back to Tiendas, and opens now when nothing is missing', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    await debounce();
    http.expectOne((r) => r.params.get('slug') === 'colegio-e2e-anexo').flush({ available: true });
    fixture.detectChanges();
    button(el, 'Siguiente').click();
    http.expectOne('/api/v1/store/manage/schools/s2/settings').flush({ ...view, missing: [] });
    fixture.detectChanges();
    button(el, 'Siguiente').click();
    http.expectOne('/api/v1/store/manage/schools/s2/settings').flush({ ...view, missing: [] });
    fixture.detectChanges();
    await flushManagers(fixture);
    button(el, 'Siguiente').click();
    http.expectOne('/api/v1/store/manage/schools/s2/settings').flush({ ...view, missing: [] });
    fixture.detectChanges();

    expect(button(el, 'Abrir ahora').disabled).toBe(false);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    button(el, 'Abrir ahora').click();
    const open = http.expectOne('/api/v1/store/manage/schools/s2/status');
    expect(open.request.body).toEqual({ status: 'OPEN' });
    open.flush({ schoolId: 's2', status: 'OPEN' });
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's2', 'configuracion']);

    button(el, 'Guardar como borrador').click();
    expect(navigate).toHaveBeenCalledWith(['/store/manage']);
  });

  /** Walks to step 4 (Productos y apertura). */
  async function toStep4(fixture: Awaited<ReturnType<typeof render>>) {
    const el = fixture.nativeElement as HTMLElement;
    await debounce();
    http.expectOne((r) => r.params.get('slug') === 'colegio-e2e-anexo').flush({ available: true });
    fixture.detectChanges();
    for (const step of [1, 2, 3]) {
      if (step === 3) await flushManagers(fixture);
      button(el, 'Siguiente').click();
      http.expectOne('/api/v1/store/manage/schools/s2/settings').flush(view);
      fixture.detectChanges();
    }
  }

  it('offers the starter template in step 4 and reloads the settings after using it (FR .14)', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const toast = TestBed.inject(Toast) as unknown as { showSuccess: ReturnType<typeof vi.fn> };
    await toStep4(fixture);
    expect(text(el)).toContain('Empieza con la plantilla de uniformes y útiles');
    expect(text(el)).toContain('Polo de diario');
    expect(text(el)).toContain('Útiles básicos');
    expect(text(el)).toContain('ocultos y sin precio');

    button(el, 'Usar la plantilla').click();
    fixture.detectChanges();
    const post = http.expectOne('/api/v1/store/manage/schools/s2/template');
    expect(post.request.method).toBe('POST');
    expect(button(el, 'Usar la plantilla').disabled).toBe(true);
    post.flush({ created: 8, skipped: 0 });
    expect(toast.showSuccess).toHaveBeenCalledWith('Se agregaron 8 productos de la plantilla.');
    http.expectOne('/api/v1/store/manage/schools/s2/settings').flush({ ...view, name: 'Recargada' });
    fixture.detectChanges();
    expect(button(el, 'Usar la plantilla').disabled).toBe(false);
    expect(text(el)).toContain('Falta: un producto visible con inventario');
  });

  it('says what was skipped, and when everything already existed', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const toast = TestBed.inject(Toast) as unknown as { showSuccess: ReturnType<typeof vi.fn> };
    await toStep4(fixture);
    button(el, 'Usar la plantilla').click();
    http.expectOne('/api/v1/store/manage/schools/s2/template').flush({ created: 5, skipped: 3 });
    http.expectOne('/api/v1/store/manage/schools/s2/settings').flush(view);
    expect(toast.showSuccess).toHaveBeenLastCalledWith('Se agregaron 5 productos de la plantilla. 3 ya existían.');
    fixture.detectChanges();
    button(el, 'Usar la plantilla').click();
    http.expectOne('/api/v1/store/manage/schools/s2/template').flush({ created: 0, skipped: 8 });
    http.expectOne('/api/v1/store/manage/schools/s2/settings').flush(view);
    expect(toast.showSuccess).toHaveBeenLastCalledWith('Tu tienda ya tiene todos los productos de la plantilla.');
  });

  it('shows the API message when the template fails', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const toast = TestBed.inject(Toast) as unknown as { showError: ReturnType<typeof vi.fn> };
    await toStep4(fixture);
    button(el, 'Usar la plantilla').click();
    http
      .expectOne('/api/v1/store/manage/schools/s2/template')
      .flush({ message: 'Solo la administración puede usar la plantilla.' }, { status: 403, statusText: 'Forbidden' });
    expect(toast.showError).toHaveBeenCalledWith('Solo la administración puede usar la plantilla.');
    fixture.detectChanges();
    expect(button(el, 'Usar la plantilla').disabled).toBe(false);
  });

  it('does not offer the template to a store manager', async () => {
    const fixture = await render(false);
    await toStep4(fixture);
    expect(text(fixture.nativeElement)).not.toContain('plantilla');
    expect(text(fixture.nativeElement)).toContain('Agregar productos');
  });
});
