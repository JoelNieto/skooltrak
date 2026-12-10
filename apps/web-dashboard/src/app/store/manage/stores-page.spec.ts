import { Confirmation, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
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
      ordersThisMonth: 3,
      openOrders: 2,
    },
    {
      schoolId: 's2',
      name: 'Colegio E2E Anexo',
      shortName: 'E2EA',
      logoUrl: null,
      slug: 'anexo',
      status: 'OFF',
      ordersThisMonth: 0,
      openOrders: 0,
    },
    {
      schoolId: 's3',
      name: 'Colegio Borrador',
      shortName: 'CB',
      logoUrl: null,
      slug: 'borrador',
      status: 'DRAFT',
      ordersThisMonth: 0,
      openOrders: 0,
    },
  ];
  const confirm = vi.fn();
  let http: HttpTestingController;

  async function render() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Confirmation, useValue: { confirm } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoresPage);
    fixture.detectChanges();
    http.expectOne('/api/v1/store/manage/schools').flush(rows);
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
    expect(draft.textContent).toContain('Abrir');
  });

  it('switches a store on without asking', async () => {
    const el = await render();
    const toggle = rowOf(el, 'Colegio E2E Anexo').querySelector('input[role="switch"]') as HTMLInputElement;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    const req = http.expectOne('/api/v1/store/manage/schools/s2/enabled');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ enabled: true });
    expect(confirm).not.toHaveBeenCalled();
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

  it('opens a draft store with Abrir', async () => {
    const el = await render();
    const button = Array.from(rowOf(el, 'Colegio Borrador').querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Abrir',
    ) as HTMLButtonElement;
    button.click();
    const req = http.expectOne('/api/v1/store/manage/schools/s3/status');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ status: 'OPEN' });
  });
});
