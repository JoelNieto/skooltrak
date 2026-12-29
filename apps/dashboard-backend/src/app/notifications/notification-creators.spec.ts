jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { UnpublishedGradesReminderService } from '../grades/unpublished-grades-reminder.service';
import { notifyStoreOrderNew, notifyStoreOrderReady } from './store-notifications';

/**
 * LOC-001-S06: a notification saves the values of its text (`params`) next to the Spanish text, and the push
 * keeps sending that Spanish.
 */
describe('notification creators (LOC-001-S06)', () => {
  const push = () => ({ sendToUser: jest.fn(async () => undefined) });

  it('tells a manager of a new order with the money grouped, in the list and the push', async () => {
    const create = jest.fn();
    const db = {
      storeOrder: {
        findUnique: jest.fn(async () => ({
          id: 'O7',
          number: 7,
          total: 1250,
          items: [{ quantity: 3 }],
          school: {
            id: 'SCH',
            organizationId: 'org-1',
            currencyCode: 'USD',
            storeSettings: { name: 'Kiosco', notifyManagers: true },
            storeManagers: [{ userId: 'u-staff' }],
          },
        })),
      },
      notification: { create },
    };
    const sender = push();

    await notifyStoreOrderNew(db as never, 'O7', sender as never);

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: 'Pedido nuevo en Kiosco',
        message: 'T-0007 · 3 artículos · $1,250.00',
        params: { store: 'Kiosco', order: 'T-0007', items: 3, total: { amount: 1250, currencyCode: 'USD' } },
      }),
    });
    expect(sender.sendToUser).toHaveBeenCalledWith(
      'u-staff',
      expect.objectContaining({ title: 'Pedido nuevo en Kiosco', body: 'T-0007 · 3 artículos · $1,250.00' }),
    );
  });

  it('tells a buyer the order is ready, keeping "the store" out of the saved values', async () => {
    const create = jest.fn();
    const db = {
      storeOrder: {
        findUnique: jest.fn(async () => ({
          id: 'O7',
          number: 7,
          pickupCode: '4821',
          deliveryMethod: 'PICKUP',
          classGroupName: null,
          student: null,
          items: [],
          user: { id: 'u-parent', email: null, name: 'Paula' },
          school: { name: 'Colegio', slug: 'colegio', organizationId: 'org-1', organization: { defaultLanguage: 'es' }, storeSettings: null },
        })),
      },
      notification: { create },
    };
    const sender = push();

    await notifyStoreOrderReady(db as never, 'O7', { push: sender as never });

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'STORE_ORDER_READY',
        title: 'Tu pedido T-0007 está listo',
        message: 'Retíralo en la tienda. Código de retiro: 4821',
        params: { delivery: 'PICKUP', order: 'T-0007', place: null, code: '4821' },
      }),
    });
    expect(sender.sendToUser).toHaveBeenCalledWith(
      'u-parent',
      expect.objectContaining({ body: 'Retíralo en la tienda. Código de retiro: 4821' }),
    );
  });

  it('reminds a teacher of unpublished grades with the count of each course', async () => {
    const teacher = { id: 't-1', userId: 'u-teacher' };
    const grade = (name: string) => ({ course: { name, teacher } });
    const prisma = {
      grade: { findMany: jest.fn(async () => [grade('Math'), grade('Math'), grade('Ciencias')]) },
      notification: { create: jest.fn() },
    };
    jest.spyOn(console, 'log').mockImplementation(() => undefined);

    await new UnpublishedGradesReminderService(prisma as never).runReminderJob();

    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: {
        recipientId: 'u-teacher',
        type: 'UNPUBLISHED_GRADES_REMINDER',
        title: 'Calificaciones sin publicar',
        message: 'Tienes 3 calificación(es) sin publicar: Math (2), Ciencias (1). Publica para que los estudiantes las vean.',
        params: { courses: [{ name: 'Math', count: 2 }, { name: 'Ciencias', count: 1 }] },
      },
    });
  });

  it('logs a failed reminder by user id only and still sends the others', async () => {
    const grade = (id: string) => ({ course: { name: 'Curso privado', teacher: { id: `t-${id}`, userId: `u-${id}` } } });
    const echo = Object.assign(new Error('Invalid value: params { name: "Curso privado" }'), { name: 'PrismaClientValidationError' });
    const create = jest.fn().mockRejectedValueOnce(echo).mockResolvedValue({});
    const prisma = { grade: { findMany: jest.fn(async () => [grade('1'), grade('2')]) }, notification: { create } };
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await new UnpublishedGradesReminderService(prisma as never).runReminderJob();

    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][0].data.recipientId).toBe('u-2');
    expect(error.mock.calls).toEqual([['[UnpublishedGradesReminder] reminder failed for user u-1: PrismaClientValidationError']]);
    expect(log).toHaveBeenLastCalledWith('[UnpublishedGradesReminder] Sent 1 reminder(s) for 2 unpublished grade(s)');
  });
});
