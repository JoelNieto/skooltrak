jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/language/language'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/email/templates'),
  sendEmail: jest.fn(),
}));

import {
  notifyStoreOrderCancelled,
  notifyStoreOrderReady,
  notifyStoreReopened,
  notifyStoreTicketsReady,
  notifyStoreTicketsVoided,
} from './store-notifications';

/** LOC-001-S08: the store's emails are in the buyer's language; its notices and pushes stay as they were. */
type Sent = { to: string; subject: string; html: string; text?: string };

function setup(o: { language?: string | null; defaultLanguage?: string; storeName?: string; deliveryMethod?: string } = {}) {
  const created: { title: string; message: string; params: unknown }[] = [];
  const sent: Sent[] = [];
  const order = {
    id: 'O1',
    number: 7,
    pickupCode: '4821',
    deliveryMethod: o.deliveryMethod ?? 'PICKUP',
    classGroupName: null,
    student: null,
    cancelReason: 'Talla equivocada',
    total: 1250,
    paymentMethod: 'CARD',
    paymentStatus: 'REFUNDED',
    items: [{ product: { name: 'Función', eventAt: new Date('2026-12-21T00:00:00Z') }, tickets: [{ code: 'ABCD2345' }] }],
    user: { id: 'u-buyer', email: 'buyer@x.test', name: 'Ángela', language: o.language ?? null },
    school: {
      name: 'Colegio',
      slug: 'a',
      organizationId: 'org-1',
      organization: { defaultLanguage: o.defaultLanguage ?? 'es' },
      timezone: 'America/Panama',
      currencyCode: 'USD',
      storeSettings: { name: o.storeName ?? 'Tienda A', pickupLocation: null, pickupHours: null },
    },
  };
  const db = {
    storeOrder: { findUnique: jest.fn(async () => order) },
    notification: { create: jest.fn(async ({ data }) => created.push(data)) },
  };
  const push = { sendToUser: jest.fn(async () => undefined) };
  const email = jest.fn(async (m: Sent) => void sent.push(m));
  return { db: db as never, findUnique: db.storeOrder.findUnique, created, sent, push, email };
}

const run = {
  ready: (w: ReturnType<typeof setup>) => notifyStoreOrderReady(w.db, 'O1', { push: w.push, email: w.email }),
  cancelled: (w: ReturnType<typeof setup>) => notifyStoreOrderCancelled(w.db, 'O1', { push: w.push, email: w.email }),
  tickets: (w: ReturnType<typeof setup>) => notifyStoreTicketsReady(w.db, 'O1', w.push, w.email),
  voided: (w: ReturnType<typeof setup>) => notifyStoreTicketsVoided(w.db, 'O1', { push: w.push, email: w.email }),
};

describe('store emails by language (LOC-001-S08) @FR-LOC-001.11 @BR-LOC-001.4', () => {
  it.each([
    ['ready', 'Tu pedido T-0007 está listo', 'Your order T-0007 is ready'],
    ['cancelled', 'Pedido T-0007 cancelado', 'Order T-0007 canceled'],
    ['tickets', 'Tus entradas de Función', 'Your tickets for Función'],
    ['voided', 'Entradas anuladas · Pedido T-0007', 'Tickets voided · Order T-0007'],
  ] as const)('%s: the buyer’s language, with the notice and the push as before', async (kind, spanish, english) => {
    const es = setup({ language: 'es', defaultLanguage: 'en' });
    const en = setup({ language: 'en' });
    await run[kind](es);
    await run[kind](en);
    expect(es.sent[0].subject).toBe(spanish);
    expect(en.sent[0].subject).toBe(english);
    expect(en.sent[0].html).toContain('<html lang="en"');
    expect(en.created).toEqual(es.created);
    expect(en.push.sendToUser.mock.calls).toEqual(es.push.sendToUser.mock.calls);
    expect(en.findUnique).toHaveBeenCalledTimes(1);
    expect(en.findUnique.mock.calls[0]).toMatchObject([
      {
        select: {
          user: { select: { language: true } },
          school: { select: { organization: { select: { defaultLanguage: true } } } },
        },
      },
    ]);
  });

  it('follows the school’s organization when the buyer chose nothing', async () => {
    const w = setup({ defaultLanguage: 'en' });
    await run.ready(w);
    expect(w.sent[0].subject).toBe('Your order T-0007 is ready');
  });

  it('gives the event’s date and the refund in English', async () => {
    const w = setup({ language: 'en' });
    await run.tickets(w);
    await run.voided(w);
    expect(w.sent[0].text).toContain('Event: Sunday, December 20, 2026, 7:00\u00a0PM');
    expect(w.sent[1].text).toContain('Refund: We’re refunding $1,250.00 to the card.');
  });

  it('words a missing store name and child in the reader’s language', async () => {
    const w = setup({ language: 'en', storeName: '  ', deliveryMethod: 'CLASSROOM' });
    await run.ready(w);
    expect(w.sent[0].text).toContain('the order for your child from the store is ready');
    expect(w.created[0].message).toBe('El pedido T-0007 de tu hijo va a su salón.');
  });

  it('writes to each subscriber of a reopened store in their own language', async () => {
    const sent: Sent[] = [];
    const created: { message: string }[] = [];
    const subscriber = (id: string, language: string | null) => ({
      id: `S-${id}`,
      user: { id, email: `${id}@x.test`, name: id, language },
    });
    const db = {
      storeReopenSubscription: {
        findMany: jest.fn(async () => [subscriber('es', 'es'), subscriber('en', 'en'), subscriber('none', null)]),
        deleteMany: jest.fn(),
      },
      school: {
        findUnique: jest.fn(async () => ({
          name: 'Colegio',
          slug: 'a',
          organizationId: 'org-1',
          organization: { defaultLanguage: 'en' },
          storeSettings: { name: 'Tienda A' },
        })),
      },
      notification: { create: jest.fn(async ({ data }) => created.push(data)) },
    };

    await expect(
      notifyStoreReopened(db as never, 'SCH', { email: async (m: Sent) => void sent.push(m) }),
    ).resolves.toBe(3);

    expect(sent.map((m) => [m.to, m.subject])).toEqual([
      ['es@x.test', 'La tienda Tienda A ya abrió'],
      ['en@x.test', 'Tienda A is open again'],
      ['none@x.test', 'Tienda A is open again'],
    ]);
    expect(new Set(created.map((n) => n.message))).toEqual(new Set(['Ya puedes hacer tu pedido.']));
    expect(db.school.findUnique).toHaveBeenCalledTimes(1);
    expect(db.storeReopenSubscription.findMany).toHaveBeenCalledTimes(1);
    expect(db.storeReopenSubscription.findMany.mock.calls[0]).toMatchObject([
      { select: { user: { select: { language: true } } } },
    ]);
  });
});
