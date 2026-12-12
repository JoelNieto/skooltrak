import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes } from '@angular/router';
import { SchoolContext } from '#/shared';
import { STORE_ROUTES } from './store.routes';

/** STO-001-S14: the legacy `/admin/*` links resolve the school from `:schoolSlug`, not from SchoolContext. */
describe('STORE_ROUTES legacy admin redirects (STO-001-S14)', () => {
  const LOOKUP = '/api/v1/store/public/schools/by-slug/colegio-e2e';

  // Only the `admin` subtree matters; the real layout/pages are lazy and not needed.
  const layout = STORE_ROUTES[0].children!;
  const admin = layout.find((r) => r.path === 'admin')!;
  const routes: Routes = [
    { path: 'store/:schoolSlug/admin', children: admin.children },
    { path: 'store/manage', children: [] },
    { path: 'store/manage/:schoolId/:rest', children: [] },
    { path: 'store/manage/:schoolId/:rest/:id', children: [] },
  ];

  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => http.verify());

  async function open(path: string, reply?: { id?: string } | 'error') {
    const nav = router.navigateByUrl(path);
    const req = await vi.waitFor(() => {
      const r = http.match(LOOKUP);
      expect(r.length).toBe(1);
      return r[0];
    });
    if (reply === 'error') req.flush('boom', { status: 500, statusText: 'Server Error' });
    else req.flush(reply ?? { id: 's1' });
    await nav;
    return router.url;
  }

  it('starts with no school in SchoolContext (fresh load)', () => {
    expect(TestBed.inject(SchoolContext).currentSchoolId()).toBeFalsy();
  });

  it.each([
    ['/store/colegio-e2e/admin/products', '/store/manage/s1/productos'],
    ['/store/colegio-e2e/admin/categories', '/store/manage/s1/productos?categorias=1'],
    ['/store/colegio-e2e/admin/products/new', '/store/manage/s1/productos/nuevo'],
    ['/store/colegio-e2e/admin/products/p9/edit', '/store/manage/s1/productos/p9'],
    ['/store/colegio-e2e/admin/orders', '/store/manage/s1/pedidos'],
  ])('%s goes to %s', async (from, to) => {
    expect(await open(from)).toBe(to);
  });

  it('falls back to /store/manage when the lookup fails', async () => {
    expect(await open('/store/colegio-e2e/admin/products/new', 'error')).toBe('/store/manage');
  });

  it('falls back to /store/manage when the lookup returns no school', async () => {
    expect(await open('/store/colegio-e2e/admin/orders', {})).toBe('/store/manage');
  });
});
