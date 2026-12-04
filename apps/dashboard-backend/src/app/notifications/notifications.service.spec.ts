jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { NotificationsService } from './notifications.service';

/** ASM-001-S08 — the inbox: a user only ever reads and changes their own notifications. */
describe('NotificationsService', () => {
  const at = new Date('2026-11-21T10:00:00Z');
  function build() {
    const prisma = {
      notification: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'n1', type: 'LOW_GRADE_HOMEROOM', title: 't', message: 'm', read: false, relatedId: 'G1:S1', createdAt: at, link: null, organization: null, student: null },
          {
            id: 'n2',
            type: 'GRADE_PUBLISHED',
            title: 'Nueva calificación',
            message: 'Ana Méndez obtuvo 4.0',
            read: false,
            relatedId: 'G2:S1',
            createdAt: at,
            link: '/parent/progress?student=S1&org=org-2',
            organization: { id: 'org-2', name: 'Fundación Norte' },
            student: { id: 'S1', firstName: 'Ana', fatherName: 'Méndez', school: { name: 'Colegio Norte' } },
          },
        ]),
        count: jest.fn().mockResolvedValue(3),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    return { prisma, service: new NotificationsService(prisma as never) };
  }
  const user = { userId: 'u-1', organizationId: 'org-1', role: 'TEACHER' } as never;

  it("lists the caller's notifications, newest first, with the unread count", async () => {
    const { prisma, service } = build();
    const list = await service.list(user, { unread: true, type: 'LOW_GRADE_HOMEROOM', take: 500 });
    expect(list).toEqual({
      notifications: [
        { id: 'n1', type: 'LOW_GRADE_HOMEROOM', title: 't', message: 'm', read: false, relatedId: 'G1:S1', createdAt: at.toISOString(), link: null, school: null, student: null },
        {
          id: 'n2',
          type: 'GRADE_PUBLISHED',
          title: 'Nueva calificación',
          message: 'Ana Méndez obtuvo 4.0',
          read: false,
          relatedId: 'G2:S1',
          createdAt: at.toISOString(),
          // MOB-003-S05: the child's school, the child and where it leads.
          link: '/parent/progress?student=S1&org=org-2',
          school: { organizationId: 'org-2', name: 'Colegio Norte' },
          student: { id: 'S1', name: 'Ana Méndez' },
        },
      ],
      unread: 3,
    });
    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { recipientId: 'u-1', read: false, type: 'LOW_GRADE_HOMEROOM' },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    );
    expect(prisma.notification.count).toHaveBeenCalledWith({ where: { recipientId: 'u-1', read: false } });
  });

  it('@BR-MOB-003.13 names the organization’s only school when the notification has no child', async () => {
    const { prisma, service } = build();
    const base = { type: 'DIRECT_MESSAGE', title: 'Mensaje', message: 'm', read: false, relatedId: null, createdAt: at, link: null, student: null };
    prisma.notification.findMany.mockResolvedValue([
      { ...base, id: 'one', organization: { id: 'org-1', name: 'Organización E2E', schools: [{ name: 'Colegio E2E' }] } },
      { ...base, id: 'two', organization: { id: 'org-2', name: 'Fundación Norte', schools: [{ name: 'Norte' }, { name: 'Norte Anexo' }] } },
    ]);

    const list = await service.list(user, {});

    expect(list.notifications.map((n) => n.school?.name)).toEqual(['Colegio E2E', 'Fundación Norte']);
    expect(prisma.notification.findMany.mock.calls[0][0].select.organization).toEqual({
      select: { id: true, name: true, schools: { select: { name: true }, take: 2 } },
    });
  });

  it('marks only the caller’s own notifications read', async () => {
    const { prisma, service } = build();
    await service.markRead(user, 'n9');
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({ where: { id: 'n9', recipientId: 'u-1' }, data: { read: true } });
    await service.markAllRead(user);
    expect(prisma.notification.updateMany).toHaveBeenLastCalledWith({ where: { recipientId: 'u-1', read: false }, data: { read: true } });
  });

  it('refuses an anonymous caller', async () => {
    const { service } = build();
    await expect(service.list(undefined, {})).rejects.toThrow('Not authenticated');
  });
});
