import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AccountDeletionService, DELETED_USER_NAME, NO_PENDING_REQUEST, ONLY_GUARDIANS } from './account-deletion.service';

const sendEmail = jest.fn(async () => ({}));
jest.mock('@/auth', () => ({ ...jest.requireActual('@/auth'), sendEmail: (...args: unknown[]) => sendEmail(...(args as [])) }));

const NOW = new Date('2026-12-03T15:00:00Z');
const paula = { userId: 'u-paula', organizationId: 'org-1', role: 'PARENT' };

function setup(pending: { id: string; requestedAt: Date; dueAt: Date } | null = null) {
  const op = () => jest.fn(async () => ({ count: 1 }));
  const prisma = {
    accountDeletionRequest: {
      findFirst: jest.fn(async () => pending),
      findMany: jest.fn(async () => [] as unknown[]),
      create: jest.fn(async ({ data }: { data: { requestedAt: Date; dueAt: Date } }) => ({ id: 'req-1', ...data })),
      updateMany: jest.fn(async () => ({ count: pending ? 1 : 0 })),
      update: jest.fn(async () => ({})),
    },
    session: { deleteMany: op() },
    account: { deleteMany: op() },
    authToken: { deleteMany: op() },
    deviceRegistration: { deleteMany: op() },
    notification: { deleteMany: op(), createMany: op() },
    member: { deleteMany: op() },
    storeCartItem: { deleteMany: op() },
    parent: { updateMany: op() },
    user: {
      findUnique: jest.fn(async () => ({ email: 'paula@familia.test', firstName: 'Paula', lastName: 'Pérez' })),
      findMany: jest.fn(async () => [{ id: 'u-admin' }]),
      update: jest.fn(async () => ({})),
    },
    $transaction: jest.fn(async (ops: unknown[]) => ops),
  };
  return { service: new AccountDeletionService(prisma as never), prisma };
}

describe('AccountDeletionService (MOB-001-S04)', () => {
  beforeEach(() => sendEmail.mockClear());

  it('@FR-MOB-001.11 records a request due in 30 days, ends the app sessions, emails and notifies admins', async () => {
    const { service, prisma } = setup();
    const view = await service.request(paula, NOW);

    expect(view).toEqual({ requestedAt: NOW.toISOString(), dueAt: '2027-01-02T15:00:00.000Z' });
    expect(prisma.accountDeletionRequest.create).toHaveBeenCalledWith({
      data: { userId: 'u-paula', requestedAt: NOW, dueAt: new Date('2027-01-02T15:00:00Z') },
    });
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-paula' } });
    expect(prisma.deviceRegistration.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-paula' } });
    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ recipientId: 'u-admin', type: 'ACCOUNT_DELETION_REQUEST', relatedId: 'req-1' })],
    });
    // LOC-001-S06: the day is Panama's, and the values are saved for the other language.
    const [[{ data }]] = prisma.notification.createMany.mock.calls as unknown as [[{ data: { message: string; params: unknown }[] }]];
    expect(data[0].message).toMatch(/pidió eliminar su cuenta\. Se eliminará el 2 de enero de 2027\.$/);
    expect(data[0].params).toMatchObject({ email: 'paula@familia.test', dueAt: '2027-01-02T15:00:00.000Z' });
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'paula@familia.test', subject: expect.stringMatching(/^Tu cuenta de Skooltrak se eliminará el /), text: expect.stringContaining('Conservar mi cuenta') }),
    );
  });

  it('@BR-MOB-001.8 refuses any role but a guardian', async () => {
    const { service, prisma } = setup();
    for (const role of ['TEACHER', 'ORG_ADMIN', 'STUDENT', 'SYSADMIN']) {
      await expect(service.request({ ...paula, role }, NOW)).rejects.toEqual(new ForbiddenException(ONLY_GUARDIANS));
    }
    expect(prisma.accountDeletionRequest.create).not.toHaveBeenCalled();
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });

  it('@BR-MOB-001.8 a second request returns the pending one, without a second email', async () => {
    const pending = { id: 'req-0', requestedAt: new Date('2026-12-01T00:00:00Z'), dueAt: new Date('2026-12-31T00:00:00Z') };
    const { service, prisma } = setup(pending);
    expect(await service.request(paula, NOW)).toEqual({ requestedAt: pending.requestedAt.toISOString(), dueAt: pending.dueAt.toISOString() });
    expect(prisma.accountDeletionRequest.create).not.toHaveBeenCalled();
    expect(prisma.session.deleteMany).toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('@BR-MOB-001.9 cancels only the caller’s own pending request', async () => {
    const { service, prisma } = setup({ id: 'req-0', requestedAt: NOW, dueAt: NOW });
    await service.cancel(paula, NOW);
    expect(prisma.accountDeletionRequest.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u-paula', status: 'PENDING' },
      data: { status: 'CANCELLED', resolvedAt: NOW },
    });

    const none = setup(null);
    await expect(none.service.cancel(paula, NOW)).rejects.toEqual(new NotFoundException(NO_PENDING_REQUEST));
  });

  it('@BR-MOB-001.10 deletes the login and scrubs the account, keeping the school’s guardian records', async () => {
    const { service, prisma } = setup();
    prisma.accountDeletionRequest.findMany.mockResolvedValue([{ id: 'req-1', userId: 'u-paula' }]);

    expect(await service.runDue(NOW)).toBe(1);
    expect(prisma.accountDeletionRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'PENDING', dueAt: { lte: NOW } } }),
    );
    for (const model of ['session', 'account', 'authToken', 'deviceRegistration', 'member', 'storeCartItem'] as const) {
      expect(prisma[model].deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-paula' } });
    }
    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({ where: { recipientId: 'u-paula' } });
    // The school's records stay, detached.
    expect(prisma.parent.updateMany).toHaveBeenCalledWith({ where: { userId: 'u-paula' }, data: { userId: null } });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u-paula' },
      data: expect.objectContaining({
        email: 'deleted-u-paula@deleted.invalid',
        name: DELETED_USER_NAME,
        roleId: null,
        banned: true,
        image: null,
        themePreference: null,
        language: null,
      }),
    });
    expect(prisma.accountDeletionRequest.update).toHaveBeenCalledWith({ where: { id: 'req-1' }, data: { status: 'DONE', resolvedAt: NOW } });
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'paula@familia.test', subject: 'Eliminamos tu cuenta de Skooltrak' }));
  });

  it('@BR-MOB-001.10 a failed deletion stays pending for the next run', async () => {
    const { service, prisma } = setup();
    prisma.accountDeletionRequest.findMany.mockResolvedValue([{ id: 'req-1', userId: 'u-paula' }]);
    prisma.$transaction.mockRejectedValueOnce(new Error('db'));
    expect(await service.runDue(NOW)).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  /** An account that reads `language` in an organization whose default is `defaultLanguage`, until it is scrubbed. */
  function readerOf(language: string | null, defaultLanguage: string) {
    const { service, prisma } = setup();
    let account = { email: 'paula@familia.test', firstName: 'Paula', lastName: 'Pérez', language, organization: { defaultLanguage } };
    const reads = prisma.user.findUnique as unknown as jest.Mock;
    reads.mockImplementation(async () => account);
    prisma.user.update.mockImplementation(async () => {
      account = { ...account, language: null, organization: null as never };
      return {};
    });
    prisma.accountDeletionRequest.findMany.mockResolvedValue([{ id: 'req-1', userId: 'u-paula' }]);
    return { service, prisma };
  }

  it.each([
    ['their choice', 'en', 'es', 'We deleted your Skooltrak account'],
    ['the organization default', null, 'en', 'We deleted your Skooltrak account'],
    ['their choice of Spanish', 'es', 'en', 'Eliminamos tu cuenta de Skooltrak'],
  ])('@BR-LOC-001.4 the last email is in %s, read before the account loses it', async (_label, language, fallback, subject) => {
    const { service } = readerOf(language, fallback);
    await service.runDue(NOW);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject }));
  });

  it('@BR-LOC-001.4 the deletion date email is in the guardian’s language', async () => {
    const { service } = readerOf('en', 'es');
    await service.request(paula, NOW);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ subject: 'Your Skooltrak account will be deleted on January 2, 2027' }),
    );
  });
});
