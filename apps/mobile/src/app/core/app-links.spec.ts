import { resolveAppLink } from './app-links';

describe('resolveAppLink (MOB-004)', () => {
  it('opens conversations and channels in the app, with the organization of the link', () => {
    expect(resolveAppLink('https://app.skooltrak.com/communication/direct/d1?org=o1')).toEqual({
      route: ['/messages/direct', 'd1'],
      organizationId: 'o1',
    });
    expect(resolveAppLink('/communication/channels/c1')).toEqual({ route: ['/messages/channels', 'c1'], organizationId: null });
    expect(resolveAppLink('/communication/inbox/i1?org=o2')).toEqual({ route: ['/messages/direct', 'i1'], organizationId: 'o2' });
  });

  it('opens a child’s course on the tab a grade or attendance notification names (MOB-003-S05)', () => {
    expect(resolveAppLink('/parent/progress?student=S1&course=C1&tab=attendance&org=o1')).toEqual({
      route: ['/courses', 'S1', 'C1'],
      organizationId: 'o1',
      queryParams: { tab: 'attendance' },
    });
    expect(resolveAppLink('/parent/progress?student=S1&course=C1')).toEqual({ route: ['/courses', 'S1', 'C1'], organizationId: null });
  });

  it('@FR-STO-001.23 opens a store and an order in the app, in the organization the link names', () => {
    expect(resolveAppLink('https://app.skooltrak.com/store/colegio-e2e?org=o1')).toEqual({
      route: ['/store', 'colegio-e2e'],
      organizationId: 'o1',
    });
    expect(resolveAppLink('/store/colegio-e2e/orders/ord-1?org=o1')).toEqual({
      route: ['/store', 'colegio-e2e', 'orders', 'ord-1'],
      organizationId: 'o1',
    });
    expect(resolveAppLink('/store/colegio-e2e/orders/ord-1')?.organizationId).toBeNull();
    // A school whose link merely starts with "manage" is still a store.
    expect(resolveAppLink('/store/manager-school')?.route).toEqual(['/store', 'manager-school']);
  });

  it('@FR-STO-001.23 never reads the back office, or a bare /store, as a store', () => {
    for (const link of [
      '/store/manage',
      '/store/manage?org=o1',
      '/store/manage/',
      '/store/manage/sch-1/pedidos',
      '/store/manage/orders/o1',
      '/store',
      '/store?org=o1',
      '/store/colegio-e2e/cart',
      '/store/colegio-e2e/orders',
    ]) {
      expect(resolveAppLink(link), link).toBeNull();
    }
  });

  it('leaves everything else to the web', () => {
    expect(resolveAppLink('/parent/progress?student=S1')).toBeNull();
    expect(resolveAppLink('/parent/finances?org=o1')).toBeNull();
    expect(resolveAppLink('/communication/direct')).toBeNull();
    expect(resolveAppLink('not a url ::')).toBeNull();
  });
});
