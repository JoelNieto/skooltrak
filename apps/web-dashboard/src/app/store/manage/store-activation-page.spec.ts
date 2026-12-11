import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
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
    pickupLocation: null,
    pickupHours: null,
    cardEnabled: true,
    notifyManagers: true,
    pauseMessage: null,
    reopensAt: null,
    openedAt: null,
    missing: ['un producto visible con inventario'],
  };
  let http: HttpTestingController;

  async function render() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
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

    button(el, 'Siguiente').click();
    const first = http.expectOne('/api/v1/store/manage/schools/s2/settings');
    expect(first.request.method).toBe('PATCH');
    expect(first.request.body).toEqual({ name: 'Tienda E2EA', description: '', slug: 'tienda-anexo' });
    first.flush({ ...view, slug: 'tienda-anexo' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="step-title"]')?.textContent).toContain('Entrega y pago');
    expect(text(el)).toContain('pagan con tarjeta');

    type(el, '[data-testid="pickup-location"]', 'Kiosco del patio');
    type(el, '[data-testid="pickup-hours"]', '7:00 a 12:00');
    fixture.detectChanges();
    button(el, 'Siguiente').click();
    const second = http.expectOne('/api/v1/store/manage/schools/s2/settings');
    expect(second.request.body).toEqual({ pickupLocation: 'Kiosco del patio', pickupHours: '7:00 a 12:00' });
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
});
