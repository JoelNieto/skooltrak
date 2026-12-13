import { Confirmation, Modal, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import Auth from '../../auth/auth';
import { StoreSettingsView } from '../store-api.service';
import StoreSettingsPage from './store-settings-page';

/** STO-001-S02 FR .6 and .7: Configuración, with Abrir tienda, Pausar, Reanudar and Apagar tienda. */
describe('StoreSettingsPage (STO-001-S02)', () => {
  // These specs wait out a 300 ms debounce, so they get more room on a loaded machine.
  vi.setConfig({ testTimeout: 15_000 });
  const base: StoreSettingsView = {
    schoolId: 's1',
    schoolName: 'Colegio E2E',
    status: 'OPEN',
    name: 'Tienda E2E',
    description: null,
    slug: 'colegio-e2e',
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
    missing: [],
  };
  const managers = [{ userId: 'u1', name: 'Sofía Secretaría', email: null, role: 'STAFF' }];
  const candidates = [{ userId: 'u2', name: 'Tomás Docente', email: 'tomas@x.test', role: 'TEACHER' }];
  const confirm = vi.fn();
  const openModal = vi.fn();
  let http: HttpTestingController;

  async function render(view: StoreSettingsView, admin = true) {
    TestBed.configureTestingModule({
      providers: [
        { provide: Auth, useValue: { hasPermission: (p: string) => admin || p !== 'MANAGE_STORE' } },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Confirmation, useValue: { confirm } },
        { provide: Modal, useValue: { open: openModal } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreSettingsPage);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.detectChanges();
    http.expectOne('/api/v1/store/manage/schools/s1/settings').flush(view);
    // STO-001-S03: once the page has its view, Encargados asks for the managers (and, for admins, the candidates).
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      http.match((r) => r.url.endsWith('/managers')).forEach((r) => r.flush(managers));
      http.match((r) => r.url.endsWith('/managers/candidates')).forEach((r) => r.flush(candidates));
    }
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const button = (el: HTMLElement, label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as
      | HTMLButtonElement
      | undefined;
  const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ') ?? '';

  beforeEach(() => {
    confirm.mockReset();
    openModal.mockReset();
  });
  afterEach(() => http.verify());

  it('the pickup and classroom switches save, and the place and hours show only while pickup is on (S08)', async () => {
    const fixture = await render(base);
    const el = fixture.nativeElement as HTMLElement;
    const toggle = (id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLInputElement;
    expect(toggle('pickup-location')).not.toBeNull();
    toggle('pickup-enabled').click();
    toggle('classroom-delivery-enabled').click();
    fixture.detectChanges();
    expect(toggle('pickup-location')).toBeNull();
    expect(toggle('pickup-hours')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 350));
    http.match((r) => r.url === '/api/v1/store/manage/slug-availability').forEach((r) => r.flush({ available: true }));
    fixture.detectChanges();
    button(el, 'Guardar cambios')!.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s1/settings');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toMatchObject({ pickupEnabled: false, classroomDeliveryEnabled: true });
    req.flush({ ...base, pickupEnabled: false, classroomDeliveryEnabled: true });
  });

  it('the family-account switch saves, with its help text (STO-001-S09)', async () => {
    const fixture = await render(base);
    const el = fixture.nativeElement as HTMLElement;
    const toggle = el.querySelector('[data-testid="charge-to-account-enabled"]') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(text(el)).toContain('Cargar a la cuenta familiar');
    expect(text(el)).toContain('Las familias con cuenta en el colegio pagan después desde su estado de cuenta.');
    toggle.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 350));
    http.match((r) => r.url === '/api/v1/store/manage/slug-availability').forEach((r) => r.flush({ available: true }));
    fixture.detectChanges();
    button(el, 'Guardar cambios')!.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s1/settings');
    expect(req.request.body).toMatchObject({ chargeToAccountEnabled: true });
    req.flush({ ...base, chargeToAccountEnabled: true });
  });

  it('the card switch reads and writes cardEnabled, and the note shows when card and family account are both off (S19)', async () => {
    const fixture = await render(base);
    const el = fixture.nativeElement as HTMLElement;
    const card = el.querySelector('[data-testid="card-enabled"]') as HTMLInputElement;
    expect(card.checked).toBe(true);
    expect(text(el)).toContain('Pagos con tarjeta');
    expect(text(el)).toContain('Pago en línea al hacer el pedido.');
    expect(el.querySelector('[data-testid="no-online-payment"]')).toBeNull();
    card.click();
    fixture.detectChanges();
    expect(text(el)).toContain('Sin tarjeta ni cuenta familiar, las familias pagarán al retirar.');
    (el.querySelector('[data-testid="charge-to-account-enabled"]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="no-online-payment"]')).toBeNull();
    (el.querySelector('[data-testid="charge-to-account-enabled"]') as HTMLInputElement).click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 350));
    http.match((r) => r.url === '/api/v1/store/manage/slug-availability').forEach((r) => r.flush({ available: true }));
    fixture.detectChanges();
    button(el, 'Guardar cambios')!.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s1/settings');
    expect(req.request.body).toMatchObject({ cardEnabled: false, chargeToAccountEnabled: false });
    req.flush({ ...base, cardEnabled: false });
  });

  it('an open store offers Pausar and Ver como familia, not Abrir tienda or Reanudar', async () => {
    const el = (await render(base)).nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="store-status"]')?.textContent?.trim()).toBe('Abierta');
    expect(button(el, 'Pausar')).toBeDefined();
    expect(button(el, 'Abrir tienda')).toBeUndefined();
    expect(button(el, 'Reanudar')).toBeUndefined();
    const family = Array.from(el.querySelectorAll('a')).find((a) => a.textContent?.trim() === 'Ver como familia');
    expect(family?.getAttribute('href')).toBe('/store/colegio-e2e');
  });

  it("a draft that misses a product can't open and says what is missing", async () => {
    const el = (await render({ ...base, status: 'DRAFT', missing: ['un producto visible con inventario'] }))
      .nativeElement as HTMLElement;
    expect(button(el, 'Abrir tienda')?.disabled).toBe(true);
    expect(text(el)).toContain('Falta: un producto visible con inventario');
  });

  it('opens a draft that has what it needs', async () => {
    const fixture = await render({ ...base, status: 'DRAFT' });
    const el = fixture.nativeElement as HTMLElement;
    button(el, 'Abrir tienda')!.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s1/status');
    expect(req.request.body).toEqual({ status: 'OPEN' });
    req.flush({ schoolId: 's1', status: 'OPEN' });
    http.expectOne('/api/v1/store/manage/schools/s1/settings').flush({ ...base, status: 'OPEN' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="store-status"]')?.textContent?.trim()).toBe('Abierta');
  });

  it('pauses with what the dialog returns, and shows the return date', async () => {
    const closed = new Subject<unknown>();
    openModal.mockReturnValue({ closed });
    const fixture = await render(base);
    const el = fixture.nativeElement as HTMLElement;
    button(el, 'Pausar')!.click();
    closed.next({ pauseMessage: 'Volvemos después de vacaciones', reopensAt: '2027-01-08' });
    const req = http.expectOne('/api/v1/store/manage/schools/s1/status');
    expect(req.request.body).toEqual({
      status: 'PAUSED',
      pauseMessage: 'Volvemos después de vacaciones',
      reopensAt: '2027-01-08',
    });
    req.flush({ schoolId: 's1', status: 'PAUSED' });
    http.expectOne('/api/v1/store/manage/schools/s1/settings').flush({
      ...base,
      status: 'PAUSED',
      pauseMessage: 'Volvemos después de vacaciones',
      reopensAt: '2027-01-08T05:00:00.000Z',
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="store-status"]')?.textContent?.trim()).toBe('En pausa · hasta 8 ene');
    expect(text(el)).toContain('Volvemos después de vacaciones');
    expect(button(el, 'Reanudar')).toBeDefined();
  });

  it('a dismissed pause dialog changes nothing', async () => {
    const closed = new Subject<unknown>();
    openModal.mockReturnValue({ closed });
    const el = (await render(base)).nativeElement as HTMLElement;
    button(el, 'Pausar')!.click();
    closed.next(undefined);
    http.expectNone('/api/v1/store/manage/schools/s1/status');
  });

  it('resumes a paused store', async () => {
    const fixture = await render({ ...base, status: 'PAUSED', pauseMessage: 'Vuelve pronto' });
    const el = fixture.nativeElement as HTMLElement;
    button(el, 'Reanudar')!.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s1/status');
    expect(req.request.body).toEqual({ status: 'OPEN' });
    req.flush({ schoolId: 's1', status: 'OPEN' });
    http.expectOne('/api/v1/store/manage/schools/s1/settings').flush(base);
    fixture.detectChanges();
    expect(button(el, 'Pausar')).toBeDefined();
  });

  it('saves a renamed store, enabling Guardar cambios only after an edit', async () => {
    const fixture = await render(base);
    const el = fixture.nativeElement as HTMLElement;
    expect(button(el, 'Guardar cambios')!.disabled).toBe(true);
    const input = el.querySelector('[data-testid="store-name"]') as HTMLInputElement;
    input.value = 'Tienda del Colegio E2E';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    // The link keeps its own value, checked on arrival; Guardar waits for the answer.
    expect(button(el, 'Guardar cambios')!.disabled).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 350));
    http.match((r) => r.url === '/api/v1/store/manage/slug-availability').forEach((r) => r.flush({ available: true }));
    fixture.detectChanges();
    expect(button(el, 'Guardar cambios')!.disabled).toBe(false);
    button(el, 'Guardar cambios')!.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s1/settings');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toMatchObject({ name: 'Tienda del Colegio E2E', slug: 'colegio-e2e' });
    req.flush({ ...base, name: 'Tienda del Colegio E2E' });
  });

  it('turns the store off after confirming, then goes back to Tiendas', async () => {
    confirm.mockReturnValue(of(true));
    const fixture = await render(base);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    button(fixture.nativeElement, 'Apagar tienda')!.click();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: '¿Apagar la tienda de Colegio E2E?' }));
    const req = http.expectOne('/api/v1/store/manage/schools/s1/enabled');
    expect(req.request.body).toEqual({ enabled: false });
    req.flush({ schoolId: 's1', status: 'OFF' });
    expect(navigate).toHaveBeenCalledWith(['/store/manage']);
  });

  // STO-001-S03: Encargados, read-only for managers, and the notification switch.
  it('an admin edits the Encargados and can turn the store off', async () => {
    const el = (await render(base)).nativeElement as HTMLElement;
    expect(text(el)).toContain('Sofía Secretaría');
    expect(el.querySelector('[aria-label="Quitar a Sofía Secretaría"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="store-manager-select"]')).not.toBeNull();
    expect(button(el, 'Apagar tienda')).toBeDefined();
  });

  it('a manager sees the list read-only, no Apagar tienda, but can switch the notification', async () => {
    const fixture = await render(base, false);
    const el = fixture.nativeElement as HTMLElement;
    expect(text(el)).toContain('Sofía Secretaría');
    expect(el.querySelector('[aria-label="Quitar a Sofía Secretaría"]')).toBeNull();
    expect(el.querySelector('[data-testid="store-manager-select"]')).toBeNull();
    expect(button(el, 'Apagar tienda')).toBeUndefined();
    expect(button(el, 'Pausar')).toBeDefined();

    const notify = el.querySelector('[data-testid="notify-managers"]') as HTMLInputElement;
    expect(notify.checked).toBe(true);
    notify.checked = false;
    notify.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 350));
    http.match((r) => r.url === '/api/v1/store/manage/slug-availability').forEach((r) => r.flush({ available: true }));
    fixture.detectChanges();
    button(el, 'Guardar cambios')!.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s1/settings');
    expect(req.request.body).toMatchObject({ notifyManagers: false });
    req.flush({ ...base, notifyManagers: false });
  });

  it('saves the school branding switch (STO-001-S07)', async () => {
    const fixture = await render(base, false);
    const el = fixture.nativeElement as HTMLElement;
    const branding = el.querySelector('[data-testid="use-school-branding"]') as HTMLInputElement;
    expect(branding.checked).toBe(true);
    expect(text(el)).toContain('Usar el logo y el color de la escuela');
    branding.checked = false;
    branding.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 350));
    http.match((r) => r.url === '/api/v1/store/manage/slug-availability').forEach((r) => r.flush({ available: true }));
    fixture.detectChanges();
    button(el, 'Guardar cambios')!.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s1/settings');
    expect(req.request.body).toMatchObject({ useSchoolBranding: false });
    req.flush({ ...base, useSchoolBranding: false });
  });

  it('shows "No tienes acceso a esta tienda." on a 403', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: Auth, useValue: { hasPermission: () => false } },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Confirmation, useValue: { confirm } },
        { provide: Modal, useValue: { open: openModal } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreSettingsPage);
    fixture.componentRef.setInput('schoolId', 's2');
    fixture.detectChanges();
    http
      .expectOne('/api/v1/store/manage/schools/s2/settings')
      .flush({ message: 'No eres encargado de esta tienda.' }, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="store-denied"]')?.textContent).toContain(
      'No tienes acceso a esta tienda.',
    );
  });
});
