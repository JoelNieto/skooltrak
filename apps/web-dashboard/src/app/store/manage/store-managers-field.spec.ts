import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { StoreManagersField } from './store-managers-field';

/** STO-001-S03 FR .8: the Encargados list, with the picker and Quitar for admins only. */
describe('StoreManagersField (STO-001-S03)', () => {
  const sofia = { userId: 'u1', name: 'Sofía Secretaría', email: null, role: 'STAFF' };
  const tomas = { userId: 'u2', name: 'Tomás Docente', email: 'tomas@x.test', role: 'TEACHER' };
  const url = '/api/v1/store/manage/schools/s1/managers';
  let http: HttpTestingController;

  /** Lets the resources issue their requests, then answers them. */
  async function answer(fixture: { detectChanges(): void }, managers: unknown[], candidates?: unknown[]) {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      http.match((r) => r.url === url).forEach((r) => r.flush(managers));
      http.match((r) => r.url === `${url}/candidates`).forEach((r) => r.flush(candidates ?? []));
    }
    fixture.detectChanges();
  }

  async function render(editable: boolean) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StoreManagersField);
    fixture.componentRef.setInput('schoolId', 's1');
    fixture.componentRef.setInput('editable', editable);
    fixture.detectChanges();
    await answer(fixture, [sofia], [tomas]);
    return fixture;
  }

  afterEach(() => http.verify());

  it('an admin lists the managers, offers the candidates and adds one', async () => {
    const fixture = await render(true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('[data-testid="store-manager-row"]')).toHaveLength(1);
    const select = el.querySelector('[data-testid="store-manager-select"]') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent?.trim())).toContain('Tomás Docente · Docente');
    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    (el.querySelector('[data-testid="store-manager-add"]') as HTMLButtonElement).click();
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ userId: 'u2' });
    req.flush([sofia, tomas]);
    await answer(fixture, [sofia, tomas], []);
    expect(el.querySelectorAll('[data-testid="store-manager-row"]')).toHaveLength(2);
  });

  it('an admin removes a manager with Quitar', async () => {
    const fixture = await render(true);
    (fixture.nativeElement.querySelector('[aria-label="Quitar a Sofía Secretaría"]') as HTMLButtonElement).click();
    const req = http.expectOne(`${url}/u1`);
    expect(req.request.method).toBe('DELETE');
    req.flush([]);
    await answer(fixture, [], [sofia, tomas]);
    expect(fixture.nativeElement.querySelectorAll('[data-testid="store-manager-row"]')).toHaveLength(0);
  });

  it('a manager only reads the list: no picker, no Quitar, no candidates request', async () => {
    const el = (await render(false)).nativeElement as HTMLElement;
    expect(el.textContent).toContain('Sofía Secretaría');
    expect(el.querySelector('[data-testid="store-manager-select"]')).toBeNull();
    expect(el.querySelector('[aria-label^="Quitar"]')).toBeNull();
    http.expectNone(`${url}/candidates`);
  });
});
