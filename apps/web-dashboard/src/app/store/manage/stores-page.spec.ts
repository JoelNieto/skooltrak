import { Confirmation, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import Auth from '../../auth/auth';
import { StoreSchoolRow } from '../store-api.service';
import StoresPage from './stores-page';

/** STO-001-S01 FR .1 and .2: Tiendas lists the schools with their status and switches their store. */
describe('StoresPage (STO-001-S01)', () => {
  const rows: StoreSchoolRow[] = [
    {
      schoolId: 's1',
      name: 'Colegio E2E',
      shortName: 'E2E',
      logoUrl: null,
      slug: 'colegio-e2e',
      status: 'OPEN',
      reopensAt: null,
      ordersThisMonth: 3,
      openOrders: 2,
      managers: ['Sofía Secretaría'],
    },
    {
      schoolId: 's2',
      name: 'Colegio E2E Anexo',
      shortName: 'E2EA',
      logoUrl: null,
      slug: 'anexo',
      status: 'OFF',
      reopensAt: null,
      ordersThisMonth: 0,
      openOrders: 0,
      managers: [],
    },
    {
      schoolId: 's3',
      name: 'Colegio Borrador',
      shortName: 'CB',
      logoUrl: null,
      slug: 'borrador',
      status: 'DRAFT',
      reopensAt: null,
      ordersThisMonth: 0,
      openOrders: 0,
      managers: [],
    },
    {
      schoolId: 's4',
      name: 'Colegio Pausa',
      shortName: 'CP',
      logoUrl: null,
      slug: 'pausa',
      status: 'PAUSED',
      reopensAt: '2027-01-08T05:00:00.000Z',
      ordersThisMonth: 0,
      openOrders: 0,
      managers: [],
    },
  ];
  const confirm = vi.fn();
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  async function render(list: StoreSchoolRow[] = rows, admin = true) {
    TestBed.configureTestingModule({
      providers: [
        { provide: Auth, useValue: { hasPermission: (p: string) => admin || p !== 'MANAGE_STORE' } },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Confirmation, useValue: { confirm } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(StoresPage);
    fixture.detectChanges();
    http.expectOne('/api/v1/store/manage/schools').flush(list);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const rowOf = (el: HTMLElement, name: string) =>
    Array.from(el.querySelectorAll('[data-testid="store-row"]')).find(
      (r) => r.textContent?.includes(name) && !(name === 'Colegio E2E' && r.textContent.includes('Anexo')),
    ) as HTMLElement;

  beforeEach(() => confirm.mockReset());

  it('shows each school with its status word, link and a labelled switch', async () => {
    const el = await render();
    expect(el.querySelector('h1')?.textContent).toContain('Tiendas');
    const open = rowOf(el, 'Colegio E2E');
    expect(open.querySelector('[data-testid="store-status"]')?.textContent?.trim()).toBe('Abierta');
    expect(open.textContent).toContain('skooltrak.com/store/colegio-e2e');
    expect(open.textContent).toContain('Administrar');
    const toggle = open.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(toggle.getAttribute('aria-label')).toBe('Encendida: Colegio E2E');

    const off = rowOf(el, 'Colegio E2E Anexo');
    expect(off.querySelector('[data-testid="store-status"]')?.textContent?.trim()).toBe('Apagada');
    expect(off.textContent).toContain('Sin tienda');
    expect((off.querySelector('input[role="switch"]') as HTMLInputElement).checked).toBe(false);

    const draft = rowOf(el, 'Colegio Borrador');
    expect(draft.querySelector('[data-testid="store-status"]')?.textContent?.trim()).toBe('Borrador');
    // Opening happens in the assistant or in Configuración, not from the row (STO-001-S02).
    expect(Array.from(draft.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Abrir')).toBe(false);

    const paused = rowOf(el, 'Colegio Pausa');
    expect(paused.querySelector('[data-testid="store-status"]')?.textContent?.trim()).toMatch(
      /^En pausa · hasta 8 ene/,
    );
  });

  it("lists each store's managers (STO-001-S03)", async () => {
    const el = await render();
    expect(rowOf(el, 'Colegio E2E').querySelector('[data-testid="store-managers-cell"]')?.textContent?.trim()).toBe(
      'Sofía Secretaría',
    );
    expect(
      rowOf(el, 'Colegio Borrador').querySelector('[data-testid="store-managers-cell"]')?.textContent?.trim(),
    ).toBe('—');
  });

  it('shows a manager no on/off switch, and keeps the title (STO-001-S03 BR .1)', async () => {
    const el = await render([rows[0], rows[2]], false);
    expect(el.querySelector('h1')?.textContent).toContain('Tiendas');
    expect(el.querySelector('input[role="switch"]')).toBeNull();
    expect(Array.from(el.querySelectorAll('th')).some((th) => th.textContent?.trim() === 'Encendida')).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends a manager of exactly one store through the entry, which lands on Resumen (STO-001-S03, S13)', async () => {
    await render([rows[0]], false);
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's1'], { replaceUrl: true });
  });

  it('links the school name to its store page', async () => {
    const el = await render();
    const link = rowOf(el, 'Colegio Borrador').querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/store/manage/s3');
  });

  it('switches a store on without asking and goes to the assistant', async () => {
    const el = await render();
    const toggle = rowOf(el, 'Colegio E2E Anexo').querySelector('input[role="switch"]') as HTMLInputElement;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    const req = http.expectOne('/api/v1/store/manage/schools/s2/enabled');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ enabled: true });
    expect(confirm).not.toHaveBeenCalled();
    req.flush({ schoolId: 's2', status: 'DRAFT' });
    expect(navigate).toHaveBeenCalledWith(['/store/manage', 's2', 'activar']);
  });

  it('asks before switching off a store with open orders, and keeps it on when cancelled', async () => {
    confirm.mockReturnValue(of(false));
    const el = await render();
    const toggle = rowOf(el, 'Colegio E2E').querySelector('input[role="switch"]') as HTMLInputElement;
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '¿Apagar la tienda de Colegio E2E?',
        message:
          'Las familias dejarán de verla en la web y en la app. Los 2 pedidos abiertos siguen en el back office para entregarlos.',
        confirmText: 'Apagar tienda',
        cancelText: 'Cancelar',
      }),
    );
    expect(toggle.checked).toBe(true);
    http.expectNone('/api/v1/store/manage/schools/s1/enabled');
  });

  it('switches it off once confirmed', async () => {
    confirm.mockReturnValue(of(true));
    const el = await render();
    const toggle = rowOf(el, 'Colegio E2E').querySelector('input[role="switch"]') as HTMLInputElement;
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    const req = http.expectOne('/api/v1/store/manage/schools/s1/enabled');
    expect(req.request.body).toEqual({ enabled: false });
  });
});
