jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../communication/channel-audience', () => ({
  audienceMembers: jest.fn(),
  channelStudentWhere: jest.fn(() => ({ classGroupId: 'G1' })),
}));

import { audienceMembers } from '../communication/channel-audience';
import {
  notificationLink,
  notifyAttendance,
  notifyConfirmationPost,
  notifyDirectMessage,
  notifyGradePublished,
} from './parent-notifications';

/** MOB-003-S05 (FR-MOB-003.10, BR-MOB-003.10): what a guardian is notified of, and what not. */
describe('parent notifications', () => {
  const ana = { firstName: 'Ana', fatherName: 'Méndez' };

  function db(over: Record<string, unknown> = {}) {
    return {
      notification: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn().mockResolvedValue({}),
      },
      user: { findUnique: jest.fn().mockResolvedValue({ name: '', firstName: 'Tomás', lastName: 'Docente' }) },
      directConversation: { findUnique: jest.fn() },
      channelPost: { findUnique: jest.fn() },
      student: { findMany: jest.fn().mockResolvedValue([]) },
      attendanceRecord: { findMany: jest.fn().mockResolvedValue([]) },
      grade: { findUnique: jest.fn() },
      parent: {},
      ...over,
    };
  }
  const created = (d: ReturnType<typeof db>) => d.notification.createMany.mock.calls[0]?.[0].data ?? [];

  it('links to a web path with the organization', () => {
    expect(notificationLink('/parent/progress', 'org 1', { student: 'S1' })).toBe('/parent/progress?student=S1&org=org+1');
  });

  describe('direct messages', () => {
    const conversation = (over: Record<string, unknown> = {}) => ({
      id: 'c1',
      kind: 'TEACHER',
      organizationId: 'org-1',
      parentUserId: 'u-paula',
      studentId: 'S1',
      student: ana,
      messages: [{ body: '¿Podemos   hablar\nmañana?' }],
      ...over,
    });

    it('a teacher writing leaves the guardian one notification about the child, linking to the conversation', async () => {
      const d = db();
      d.directConversation.findUnique.mockResolvedValue(conversation());
      expect(await notifyDirectMessage(d as never, 'c1', 'u-tomas')).toBe(1);
      expect(d.notification.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          recipientId: 'u-paula',
          type: 'DIRECT_MESSAGE',
          title: 'Mensaje de Tomás Docente',
          message: 'Sobre Ana Méndez: ¿Podemos hablar mañana?',
          params: { from: 'Tomás Docente', child: 'Ana Méndez', snippet: '¿Podemos hablar mañana?' },
          relatedId: 'c1',
          organizationId: 'org-1',
          studentId: 'S1',
          link: '/communication/direct/c1?org=org-1',
        }),
      });
    });

    it('copies the message without formatting markers @BR-COM-005.2', async () => {
      const d = db();
      d.directConversation.findUnique.mockResolvedValue(conversation({ messages: [{ body: '**Mañana** traer:\n- [Permiso](https://x.org/p)' }] }));
      await notifyDirectMessage(d as never, 'c1', 'u-tomas');
      expect(d.notification.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ message: 'Sobre Ana Méndez: Mañana traer: Permiso' }),
      });
    });

    it('updates the unread one instead of piling up, and never names who answered the school inbox', async () => {
      const d = db();
      d.directConversation.findUnique.mockResolvedValue(conversation({ kind: 'SCHOOL_INBOX', student: null }));
      d.notification.findFirst.mockResolvedValue({ id: 'n1' });
      await notifyDirectMessage(d as never, 'c1', 'u-staff');
      // Only an unread message notification of this conversation is rewritten, never another kind.
      expect(d.notification.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { recipientId: 'u-paula', type: 'DIRECT_MESSAGE', relatedId: 'c1', read: false } }),
      );
      expect(d.notification.create).not.toHaveBeenCalled();
      expect(d.notification.update).toHaveBeenCalledWith({
        where: { id: 'n1' },
        // LOC-001-S06: the values are rewritten with the text, so both languages show the new message.
        data: expect.objectContaining({
          title: 'Mensaje de la escuela',
          message: '¿Podemos hablar mañana?',
          params: { from: null, child: null, snippet: '¿Podemos hablar mañana?' },
        }),
      });
    });

    it('the guardian writing notifies nobody', async () => {
      const d = db();
      d.directConversation.findUnique.mockResolvedValue(conversation());
      expect(await notifyDirectMessage(d as never, 'c1', 'u-paula')).toBe(0);
      expect(d.notification.create).not.toHaveBeenCalled();
    });
  });

  describe('posts to confirm', () => {
    const post = (over: Record<string, unknown> = {}) => ({
      id: 'p1',
      body: 'Firmen el permiso de la gira.',
      authorId: 'u-tomas',
      requiresConfirmation: true,
      deletedAt: null,
      channel: { id: 'ch1', name: 'Familias 7°A', organizationId: 'org-1', audienceParents: true },
      ...over,
    });
    const members = new Map([
      ['u-paula', { userId: 'u-paula', name: 'Paula', kind: 'PARENT', students: ['Ana Méndez'] }],
      ['u-luis', { userId: 'u-luis', name: 'Luis', kind: 'PARENT', students: ['Beto', 'Carla'] }],
      ['u-ana', { userId: 'u-ana', name: 'Ana', kind: 'STUDENT', students: [] }],
      ['u-tomas', { userId: 'u-tomas', name: 'Tomás', kind: 'PARENT', students: [] }],
    ]);

    beforeEach(() => (audienceMembers as jest.Mock).mockResolvedValue(members));

    it('notifies the guardians in the audience, not students nor the author, naming the child when there is one', async () => {
      const d = db();
      d.channelPost.findUnique.mockResolvedValue(post());
      d.student.findMany.mockResolvedValue([
        { id: 'S1', parents: [{ userId: 'u-paula' }] },
        { id: 'S2', parents: [{ userId: 'u-luis' }] },
        { id: 'S3', parents: [{ userId: 'u-luis' }] },
      ]);
      expect(await notifyConfirmationPost(d as never, 'p1')).toBe(2);
      expect(created(d)).toEqual([
        expect.objectContaining({
          recipientId: 'u-paula',
          type: 'CHANNEL_CONFIRMATION',
          title: 'Confirma la lectura en «Familias 7°A»',
          message: 'Firmen el permiso de la gira.',
          studentId: 'S1',
          link: '/communication/channels/ch1?org=org-1',
        }),
        expect.objectContaining({ recipientId: 'u-luis', studentId: null }),
      ]);
    });

    it('sends nothing for a post that needs no confirmation, a deleted one, or twice', async () => {
      const d = db();
      d.channelPost.findUnique.mockResolvedValueOnce(post({ requiresConfirmation: false }));
      expect(await notifyConfirmationPost(d as never, 'p1')).toBe(0);
      d.channelPost.findUnique.mockResolvedValueOnce(post({ deletedAt: new Date() }));
      expect(await notifyConfirmationPost(d as never, 'p1')).toBe(0);
      d.channelPost.findUnique.mockResolvedValueOnce(post());
      d.notification.findMany.mockResolvedValueOnce([
        { recipientId: 'u-paula', relatedId: 'p1' },
        { recipientId: 'u-luis', relatedId: 'p1' },
      ]);
      expect(await notifyConfirmationPost(d as never, 'p1')).toBe(0);
      expect(d.notification.createMany).not.toHaveBeenCalled();
    });
  });

  describe('attendance', () => {
    const record = (id: string, status: string) => ({
      id,
      status,
      studentId: 'S1',
      student: { ...ana, parents: [{ userId: 'u-paula' }, { userId: null }] },
      attendanceSession: {
        date: new Date('2026-12-03T00:00:00Z'),
        organizationId: 'org-1',
        courseId: 'C1',
        course: { subject: { name: 'Matemáticas' } },
      },
    });

    it('tells the guardians of an absence or a late arrival, once per record and status', async () => {
      const d = db();
      d.attendanceRecord.findMany.mockResolvedValue([record('r1', 'ABSENT'), record('r2', 'LATE')]);
      d.notification.findMany.mockResolvedValue([{ recipientId: 'u-paula', relatedId: 'r2:LATE' }]);
      expect(await notifyAttendance(d as never, ['r1', 'r2', 'r3'], 'u-tomas')).toBe(1);
      expect(d.attendanceRecord.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['r1', 'r2', 'r3'] }, status: { in: ['ABSENT', 'LATE'] } } }),
      );
      expect(created(d)).toEqual([
        expect.objectContaining({
          recipientId: 'u-paula',
          type: 'ATTENDANCE_RECORDED',
          title: 'Ausencia registrada',
          message: 'Ana Méndez ausente en Matemáticas el 3 de diciembre.',
          params: { child: 'Ana Méndez', status: 'ABSENT', subject: 'Matemáticas', date: '2026-12-03' },
          relatedId: 'r1:ABSENT',
          studentId: 'S1',
          link: '/parent/progress?student=S1&course=C1&tab=attendance&org=org-1',
        }),
      ]);
    });
  });

  describe('published grades', () => {
    const grade = (over: Record<string, unknown> = {}) => ({
      id: 'G1',
      title: 'Ensayo',
      published: true,
      course: { id: 'C1', organizationId: 'org-1', subject: { name: 'Matemáticas' } },
      studentGrades: [{ studentId: 'S1', score: 4, student: { ...ana, parents: [{ userId: 'u-paula' }] } }],
      ...over,
    });

    it('tells each child’s guardians the score, once per grade and child', async () => {
      const d = db();
      d.grade.findUnique.mockResolvedValue(grade());
      expect(await notifyGradePublished(d as never, 'G1', { actorUserId: 'u-tomas' })).toBe(1);
      expect(created(d)).toEqual([
        expect.objectContaining({
          recipientId: 'u-paula',
          type: 'GRADE_PUBLISHED',
          title: 'Nueva calificación',
          message: 'Ana Méndez obtuvo 4.0 en «Ensayo» de Matemáticas.',
          relatedId: 'G1:S1',
          link: '/parent/progress?student=S1&course=C1&tab=grades&org=org-1',
        }),
      ]);

      const again = db();
      again.grade.findUnique.mockResolvedValue(grade());
      again.notification.findMany.mockResolvedValue([{ recipientId: 'u-paula', relatedId: 'G1:S1' }]);
      expect(await notifyGradePublished(again as never, 'G1')).toBe(0);
    });

    it('an unpublished grade notifies nobody', async () => {
      const d = db();
      d.grade.findUnique.mockResolvedValue(grade({ published: false }));
      expect(await notifyGradePublished(d as never, 'G1')).toBe(0);
      expect(d.notification.createMany).not.toHaveBeenCalled();
    });
  });
});
