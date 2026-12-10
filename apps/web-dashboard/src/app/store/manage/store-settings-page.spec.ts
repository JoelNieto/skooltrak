import { Confirmation, Modal, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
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
    pickupLocation: null,
    pickupHours: null,
    cardEnabled: true,
    pauseMessage: null,
    reopensAt: null,
    openedAt: null,
    missing: [],
  };
  const confirm = vi.fn();
  const openModal = vi.fn();
  let http: HttpTestingController;

  async function render(view: StoreSettingsView) {
    TestBed.configureTestingModule({
      providers: [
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
});
