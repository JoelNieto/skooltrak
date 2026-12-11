import { storeNavItem } from './nav-pages';

/** STO-001-S03 BR .18: which *Tienda* item the sidebar shows. */
describe('storeNavItem (STO-001-S03)', () => {
  const base = {
    canManage: false,
    canOperate: false,
    badge: undefined,
    storeVisible: false,
    buyerLink: ['/store', 'e2e'],
    cart: 2,
  };

  it('an admin goes to Tiendas with the count of new orders', () => {
    expect(
      storeNavItem({ ...base, canManage: true, canOperate: true, badge: { schools: 3, newOrders: 5 } }),
    ).toMatchObject({
      label: 'Tienda',
      link: ['/store', 'manage'],
      count: 5,
    });
  });

  it('a manager of at least one store goes to Tiendas with the count, even when the store is not visible to buyers', () => {
    expect(storeNavItem({ ...base, canOperate: true, badge: { schools: 1, newOrders: 2 } })).toMatchObject({
      link: ['/store', 'manage'],
      count: 2,
    });
  });

  it('a user with OPERATE_STORE who manages no store gets the buyer item, or none', () => {
    const none = { schools: 0, newOrders: 0 };
    expect(storeNavItem({ ...base, canOperate: true, badge: none, storeVisible: true })).toMatchObject({
      link: ['/store', 'e2e'],
      count: 2,
    });
    expect(storeNavItem({ ...base, canOperate: true, badge: none })).toBeNull();
    // The badge hasn't loaded yet: never flash the manager item.
    expect(storeNavItem({ ...base, canOperate: true, storeVisible: true })).toMatchObject({ link: ['/store', 'e2e'] });
  });

  it('a family sees the buyer item only while the store is open or paused', () => {
    expect(storeNavItem({ ...base, storeVisible: true })).toMatchObject({
      link: ['/store', 'e2e'],
      count: 2,
      tone: 'action',
    });
    expect(storeNavItem(base)).toBeNull();
  });
});
