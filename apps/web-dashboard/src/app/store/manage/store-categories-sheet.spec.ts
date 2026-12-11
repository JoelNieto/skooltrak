import { Confirmation, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { StoreCategoryRow } from '../store-api.service';
import { StoreCategoriesSheet } from './store-categories-sheet';

/** STO-001-S05 FR .12: the Categorías sheet, with arrows instead of drag and drop. */
describe('StoreCategoriesSheet (STO-001-S05)', () => {
  beforeAll(() => {
    const proto = HTMLDialogElement.prototype;
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  });

  const ADMIN = '/api/v1/store/admin/categories';
  const row = (id: string, name: string, sortOrder: number, active = true): StoreCategoryRow => ({
    id,
    schoolId: 's1',
    name,
    description: null,
    sortOrder,
    active,
  });
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn();
  let http: HttpTestingController;
  let changed: ReturnType<typeof vi.fn>;

  async function render(categories: StoreCategoryRow[], counts: Record<string, number> = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreCategoriesSheet);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.componentRef.setInput('categories', categories);
    fixture.componentRef.setInput('productCounts', counts);
    changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture;
  }

  const qa = (f: { nativeElement: HTMLElement }, id: string) =>
    Array.from(f.nativeElement.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const names = (f: { nativeElement: HTMLElement }) => qa(f, 'category-row').map((r) => r.getAttribute('data-name'));

  afterEach(() => {
    http.verify();
    vi.clearAllMocks();
  });

  it('lists the categories in order, the first with no up arrow and the last with no down arrow', async () => {
    const f = await render([row('a', 'Uniformes', 0), row('b', 'Útiles', 1)]);
    expect(names(f)).toEqual(['Uniformes', 'Útiles']);
    expect((qa(f, 'category-up')[0] as HTMLButtonElement).disabled).toBe(true);
    expect((qa(f, 'category-down')[1] as HTMLButtonElement).disabled).toBe(true);
    expect(qa(f, 'category-up')[1].getAttribute('aria-label')).toBe('Subir Útiles');
  });

  it('moving a category up swaps the sort order with its neighbour, one PATCH each', async () => {
    const f = await render([row('a', 'Uniformes', 0), row('b', 'Útiles', 1)]);
    qa(f, 'category-up')[1].click();
    const patches = http.match((r) => r.method === 'PATCH' && r.url === ADMIN);
    expect(patches.map((p) => p.request.body)).toEqual([
      { id: 'b', sortOrder: 0 },
      { id: 'a', sortOrder: 1 },
    ]);
    patches.forEach((p) => p.flush({}));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('moves even when every sort order is 0, by renumbering', async () => {
    const f = await render([row('a', 'Uniformes', 0), row('b', 'Útiles', 0), row('c', 'Medias', 0)]);
    qa(f, 'category-down')[0].click();
    const patches = http.match((r) => r.method === 'PATCH');
    expect(patches.map((p) => p.request.body)).toEqual([
      { id: 'a', sortOrder: 1 },
      { id: 'c', sortOrder: 2 },
    ]);
    patches.forEach((p) => p.flush({}));
  });

  it('renames in place, ignoring an empty or unchanged name', async () => {
    const f = await render([row('a', 'Uniformes', 0)]);
    const input = qa(f, 'category-name')[0] as HTMLInputElement;
    input.value = '  ';
    input.dispatchEvent(new Event('change'));
    expect(input.value).toBe('Uniformes');
    input.value = 'Ropa';
    input.dispatchEvent(new Event('change'));
    const patch = http.expectOne((r) => r.method === 'PATCH');
    expect(patch.request.body).toEqual({ id: 'a', name: 'Ropa' });
    patch.flush({});
  });

  it('hides a category with its switch, and snaps the switch back if the API refuses', async () => {
    const f = await render([row('a', 'Uniformes', 0)]);
    const toggle = qa(f, 'category-visible')[0] as HTMLInputElement;
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.checked).toBe(true);
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    const patch = http.expectOne((r) => r.method === 'PATCH');
    expect(patch.request.body).toEqual({ id: 'a', active: false });
    patch.flush({ message: 'No.' }, { status: 400, statusText: 'Bad Request' });
    expect(toggle.checked).toBe(true);
    expect(toast.showError).toHaveBeenCalledWith('No.');
  });

  it('asks how many products lose their category before deleting', async () => {
    confirm.mockReturnValue(of(true));
    const f = await render([row('a', 'Uniformes', 0)], { a: 3 });
    qa(f, 'category-delete')[0].click();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: '¿Eliminar Uniformes?', message: 'Sus 3 productos quedan sin categoría.' }),
    );
    http.expectOne((r) => r.method === 'DELETE' && r.url === `${ADMIN}/a`).flush(true);
    expect(changed).toHaveBeenCalled();
  });

  it('does not delete when the confirmation is declined', async () => {
    confirm.mockReturnValue(of(false));
    const f = await render([row('a', 'Uniformes', 0)]);
    qa(f, 'category-delete')[0].click();
    http.expectNone((r) => r.method === 'DELETE');
  });

  it('adds a category at the end', async () => {
    const f = await render([row('a', 'Uniformes', 0), row('b', 'Útiles', 4)]);
    const input = qa(f, 'category-new-name')[0] as HTMLInputElement;
    input.value = 'Medias';
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
    (qa(f, 'category-add')[0] as HTMLButtonElement).click();
    const post = http.expectOne((r) => r.method === 'POST' && r.url === ADMIN);
    expect(post.request.body).toEqual({ schoolId: 's1', name: 'Medias', sortOrder: 5 });
    post.flush({});
  });
});
