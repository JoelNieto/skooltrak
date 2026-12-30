import type { StoreCheckoutOptionsData } from './store';
import { deliveryGroups, digitalGroups, FOR_ME, groupByChild, noMethodsText } from './store-buying';

/** The cart and checkout rules the web and the family app share (moved from the web in STO-001-S12). */
describe('store-buying (STO-001-S08, S10)', () => {
  const line = (id: string, studentId: string | null, firstName: string | null, fulfillment = 'PICKUP') => ({
    id,
    studentId,
    student: firstName ? { firstName } : null,
    variant: { product: { fulfillment } },
  });
  const options = (over: Partial<StoreCheckoutOptionsData> = {}): StoreCheckoutOptionsData => ({
    methods: ['CARD'],
    hasDigital: false,
    familyAccountUnavailable: null,
    children: [
      { id: 'ana', firstName: 'Ana', classGroupName: '7°A', deliveryMethods: ['CLASSROOM', 'PICKUP'] },
      { id: 'beto', firstName: 'Beto', classGroupName: null, deliveryMethods: ['PICKUP'] },
    ],
    canBuyForMe: false,
    selfDeliveryMethods: ['PICKUP'],
    pickupLocation: ' Biblioteca ',
    pickupHours: '7:30 a 9:00',
    ...over,
  });

  it('groups the lines by child, by name, with "Para mí" last', () => {
    const groups = groupByChild([line('1', null, null), line('2', 'beto', 'Beto'), line('3', 'ana', 'Ana'), line('4', 'beto', 'Beto')]);
    expect(groups.map((g) => [g.key, g.title, g.lines.map((l) => l.id)])).toEqual([
      ['ana', 'Para Ana', ['3']],
      ['beto', 'Para Beto', ['2', '4']],
      [FOR_ME, 'Para mí', ['1']],
    ]);
  });

  it('@FR-STO-001.17 defaults to classroom, keeps a pick while it is offered, and words the pickup place', () => {
    const lines = [line('1', 'ana', 'Ana'), line('2', 'beto', 'Beto')];
    const [ana, beto] = deliveryGroups(lines, options(), {});
    expect([ana.method, beto.method]).toEqual(['CLASSROOM', 'PICKUP']);
    expect(ana.labels).toEqual({ CLASSROOM: 'En su salón · 7°A', PICKUP: 'Retiro en la tienda · Biblioteca (7:30 a 9:00)' });
    const picked = deliveryGroups(lines, options(), { ana: 'PICKUP', beto: 'CLASSROOM' });
    expect(picked.map((g) => g.method)).toEqual(['PICKUP', 'PICKUP']);
  });

  it('@BR-STO-001.13 has no method for a child nobody can deliver to, and says so', () => {
    const none = options({ children: [{ id: 'ana', firstName: 'Ana', classGroupName: null, deliveryMethods: [] }] });
    const [ana] = deliveryGroups([line('1', 'ana', 'Ana')], none, {});
    expect(ana.method).toBeNull();
    expect(ana.blocked).toBe('Retiro en la tienda no está disponible para Ana');
  });

  it('@BR-STO-001.16 leaves the tickets out of the delivery choices', () => {
    const lines = [line('1', 'ana', 'Ana', 'DIGITAL'), line('2', 'beto', 'Beto')];
    expect(deliveryGroups(lines, options(), {}).map((g) => g.key)).toEqual(['beto']);
    expect(digitalGroups(lines).map((g) => g.title)).toEqual(['Para Ana']);
  });

  it('"Para mí" takes the delivery of the caller, sent with no student', () => {
    const [me] = deliveryGroups([line('1', null, null)], options(), {});
    expect([me.studentId, me.method]).toEqual([null, 'PICKUP']);
  });

  it('says why no payment method is offered', () => {
    expect(noMethodsText(true)).toBe('Las entradas digitales se pagan con tarjeta o cuenta familiar.');
    expect(noMethodsText(false)).toBe('No hay un método de pago disponible para ti en esta tienda.');
  });
});
