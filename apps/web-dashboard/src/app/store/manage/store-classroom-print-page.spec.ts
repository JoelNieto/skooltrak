import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StoreClassroomList } from '../store-api.service';
import StoreClassroomPrintPage from './store-classroom-print-page';

/** STO-001-S18 FR .10: the classroom delivery list, one page per group. */
describe('StoreClassroomPrintPage (STO-001-S18)', () => {
  vi.setConfig({ testTimeout: 15_000 });
  const list: StoreClassroomList = {
    total: 2,
    groups: [
      {
        name: '6°B E2E',
        orders: [
          { id: 'o3', number: 3, numberLabel: 'T-0003', childFirstName: 'Carla', childLastName: 'Díaz', items: [{ quantity: 1, productName: 'Gorra', variantLabel: null }], notes: null },
        ],
      },
      {
        name: '7°A E2E',
        orders: [
          {
            id: 'o1',
            number: 1,
            numberLabel: 'T-0001',
            childFirstName: 'Ana',
            childLastName: 'Pérez',
            items: [
              { quantity: 2, productName: 'Polo E2E', variantLabel: 'M' },
              { quantity: 1, productName: 'Gorra', variantLabel: null },
            ],
            notes: 'Sin bolsa',
          },
        ],
      },
    ],
  };
  let http: HttpTestingController;

  async function render(result: StoreClassroomList, inputs: { grupo?: string; q?: string } = {}) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreClassroomPrintPage);
    fixture.componentRef.setInput('schoolId', 's1');
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    http.expectOne('/api/v1/store/manage/schools/s1/settings').flush({ name: 'Tienda E2E', schoolName: 'Colegio E2E' });
    http.expectOne('/api/v1/store/manage/schools').flush([{ schoolId: 's1', logoUrl: 'https://logo/x.png' }]);
    const req = http.expectOne((r) => r.url === '/api/v1/store/admin/orders/classroom-list');
    req.flush(result);
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, req };
  }
  const all = (el: HTMLElement, id: string) => Array.from(el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const text = (e: HTMLElement | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  afterEach(() => http.verify());

  it('prints one section per group with the store, the count, each child, the items, the number and a Recibido box', async () => {
    const { el } = await render(list);
    const groups = all(el, 'print-group');
    expect(groups).toHaveLength(2);
    expect(text(all(el, 'print-title')[1])).toBe('Entregas en el salón · 7°A E2E');
    expect(text(all(el, 'print-store')[0])).toBe('Tienda E2E');
    expect(all(el, 'print-logo')).toHaveLength(2);
    expect(text(all(el, 'print-count')[1])).toBe('1 pedido');
    const row = text(all(groups[1], 'print-row')[0]);
    expect(row).toContain('Pérez, Ana');
    expect(row).toContain('2 × Polo E2E (M)');
    expect(row).toContain('1 × Gorra');
    expect(row).toContain('T-0001');
    expect(text(all(groups[1], 'print-note')[0])).toBe('Nota: Sin bolsa');
    expect(all(groups[1], 'print-received')).toHaveLength(1);
  });

  it('starts a new page for each group after the first', async () => {
    const { el } = await render(list);
    const [first, second] = all(el, 'print-group');
    expect(first.classList.contains('print:break-before-page')).toBe(false);
    expect(second.classList.contains('print:break-before-page')).toBe(true);
  });

  it('asks the API with the board group and search, and Volver keeps them', async () => {
    const { el, req } = await render(list, { grupo: '7°A E2E', q: 'ana' });
    expect(req.request.params.get('group')).toBe('7°A E2E');
    expect(req.request.params.get('q')).toBe('ana');
    expect((el.querySelector('[data-testid="print-back"]') as HTMLAnchorElement).getAttribute('href')).toBe(
      '/store/manage/s1/pedidos?grupo=7%C2%B0A%20E2E&q=ana',
    );
  });

  it('with nothing to print says so and disables Imprimir', async () => {
    const { el } = await render({ groups: [], total: 0 }, { grupo: '8°A E2E' });
    expect(text(el.querySelector('[data-testid="print-empty"]') as HTMLElement)).toBe(
      'No hay pedidos listos para entregar en salones.',
    );
    expect((el.querySelector('[data-testid="print-now"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('Imprimir opens the browser print', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const { el } = await render(list);
    (el.querySelector('[data-testid="print-now"]') as HTMLButtonElement).click();
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });
});
