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

  it('leaves everything else to the web', () => {
    expect(resolveAppLink('/parent/finances?org=o1')).toBeNull();
    expect(resolveAppLink('/communication/direct')).toBeNull();
    expect(resolveAppLink('not a url ::')).toBeNull();
  });
});
