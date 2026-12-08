import { ForbiddenException } from '@nestjs/common';
import { noMentions } from './test-mentions';

/* eslint-disable @typescript-eslint/no-explicit-any */
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { ChannelsService } from './channels.service';

/**
 * COM-005-S07: `channels/recent` on the family homes. The parent u-parent follows Sofía (st-sofia, 6.° A,
 * group G1) and Mateo (st-mateo, 9.° B, group G2); u-other follows st-other. u-student is st-sofia's account.
 */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const parent = user('u-parent', 'PARENT');
const student = user('u-student', 'STUDENT');

const child = (id: string, firstName: string, classGroupId: string, organizationId = 'org-1') => ({
  id,
  firstName,
  fatherName: 'Pérez',
  organizationId,
  schoolId: 'S1',
  classGroupId,
  classGroup: { studyPlanId: 'P1' },
  courseEnrollments: [],
});
const sofia = child('st-sofia', 'Sofía', 'G1');
const mateo = child('st-mateo', 'Mateo', 'G2');
const links: Record<string, ReturnType<typeof child>[]> = { 'u-parent': [sofia, mateo], 'u-other': [child('st-other', 'Ana', 'G3', 'org-2')] };

const DAY = 24 * 60 * 60 * 1000;
const channelRow = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  organizationId: 'org-1',
  scope: 'CLASS_GROUP',
  schoolId: 'S1',
  studyPlanId: null,
  classGroupId: 'G1',
  courseId: null,
  assignmentId: null,
  name: '6.° A',
  organization: { name: 'Org' },
  school: { name: 'Escuela' },
  studyPlan: null,
  classGroup: { name: '6.° A' },
  course: null,
  assignment: null,
  ...over,
});
const postRow = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  body: '**Gira** al museo',
  createdAt: new Date(Date.now() - DAY),
  requiresConfirmation: false,
  channelId: 'CH1',
  authorId: 'u-teacher',
  channel: channelRow('CH1'),
  author: null,
  reads: [],
  ...over,
});

function setup(opts: { latest?: unknown[]; pending?: unknown } = {}) {
  const prisma = {
    teacher: { findFirst: jest.fn(async () => null) },
    student: {
      findFirst: jest.fn(async ({ where }) => {
        const mine = links[where.parents.some.userId] ?? [];
        return mine.find((s) => s.id === where.id) ?? null;
      }),
      findMany: jest.fn(async ({ where }) => {
        if (where.userId === 'u-student') return [sofia];
        return links[where.parents?.some?.userId] ?? [];
      }),
    },
    channelPost: {
      findMany: jest.fn(async (...args: Record<string, any>[]) => (args.length ? (opts.latest ?? []) : [])),
      findFirst: jest.fn(async (...args: Record<string, any>[]) => (args.length ? (opts.pending ?? null) : null)),
    },
  };
  const queries = () => Object.values(prisma).reduce((n, m) => n + Object.values(m).reduce((k, fn) => k + fn.mock.calls.length, 0), 0);
  return { service: new ChannelsService(prisma as never, noMentions), prisma, queries };
}

const NOT_LINKED = 'No puedes ver la información de este estudiante';

describe('ChannelsService.recent (COM-005-S07)', () => {
  describe('child scope @BR-COM-005.9', () => {
    it("narrows to the child's channels for parents, leaving the sibling's out", async () => {
      const { service, prisma } = setup();
      await service.recent(parent, 5, 'st-sofia');
      const where = JSON.stringify(prisma.channelPost.findMany.mock.calls[0][0].where);
      expect(where).toContain('G1');
      expect(where).not.toContain('G2');
      expect(where).toContain('"audienceParents":true');
      expect(where).not.toContain('"audienceStudents"');
    });

    it('refuses a child of the caller that is not linked, a student account and a stranger @BR-HOM-001.9', async () => {
      const { service } = setup();
      await expect(service.recent(parent, 5, 'st-other')).rejects.toThrow(new ForbiddenException(NOT_LINKED));
      await expect(service.recent(student, 5, 'st-sofia')).rejects.toThrow(new ForbiddenException(NOT_LINKED));
      await expect(service.recent(parent, 5, 'nope')).rejects.toThrow(new ForbiddenException(NOT_LINKED));
    });

    it("is scoped to the child's own organization, never the caller's session one", async () => {
      const { service, prisma } = setup();
      await service.recent(user('u-other', 'PARENT', 'org-1'), 5, 'st-other');
      const where = JSON.stringify(prisma.channelPost.findMany.mock.calls[0][0].where);
      expect(where).toContain('"organizationId":"org-2"');
      expect(where).not.toContain('"organizationId":"org-1"');
    });

    it('is not narrowed without studentId: every child and the caller as student', async () => {
      const { service, prisma } = setup();
      await service.recent(parent, 5);
      const where = JSON.stringify(prisma.channelPost.findMany.mock.calls[0][0].where);
      expect(where).toContain('G1');
      expect(where).toContain('G2');
      expect(prisma.student.findFirst).not.toHaveBeenCalled();
    });

    it('does not depend on the number of posts for its queries', async () => {
      const few = setup({ latest: [postRow('P1')] });
      await few.service.recent(parent, 5, 'st-sofia');
      const many = setup({ latest: Array.from({ length: 5 }, (_, i) => postRow(`P${i}`)) });
      await many.service.recent(parent, 5, 'st-sofia');
      expect(many.queries()).toBe(few.queries());
    });
  });

  describe('the posts @FR-COM-005.19', () => {
    it("carries the caller's own confirmation and unread state", async () => {
      const at = new Date(Date.now() - 1000);
      const { service } = setup({
        latest: [
          postRow('P1', { requiresConfirmation: true, reads: [{ confirmedAt: at }] }),
          postRow('P2', { requiresConfirmation: true }),
          postRow('P3', { reads: [{ confirmedAt: null }] }),
        ],
      });
      const [p1, p2, p3] = await service.recent(parent, 5, 'st-sofia');
      expect([p1.confirmed, p1.confirmedAt, p1.unread]).toEqual([true, at.toISOString(), false]);
      expect([p2.confirmed, p2.confirmedAt, p2.unread, p2.requiresConfirmation]).toEqual([false, null, true, true]);
      expect([p3.confirmedAt, p3.unread]).toEqual([null, false]);
    });

    it('brings the waiting confirmation post along when it is older than the latest', async () => {
      const old = postRow('OLD', { requiresConfirmation: true, createdAt: new Date(Date.now() - 20 * DAY) });
      const { service, prisma } = setup({ latest: [postRow('P1')], pending: old });
      const posts = await service.recent(parent, 5, 'st-sofia');
      expect(posts.map((p) => p.id)).toEqual(['P1', 'OLD']);
      const where = prisma.channelPost.findFirst.mock.calls[0][0].where;
      expect(where).toEqual(expect.objectContaining({ requiresConfirmation: true, reads: { none: { userId: 'u-parent', confirmedAt: { not: null } } } }));
      expect(where.createdAt.gte.getTime()).toBeLessThan(Date.now() - 29 * DAY);
    });

    it('does not repeat a waiting post that is already among the latest', async () => {
      const waiting = postRow('P1', { requiresConfirmation: true });
      const { service } = setup({ latest: [waiting, postRow('P2')], pending: waiting });
      expect((await service.recent(parent, 5, 'st-sofia')).map((p) => p.id)).toEqual(['P1', 'P2']);
    });

    it('gives the channel tile: scope, target and course colour and icon on course channels', async () => {
      const course = channelRow('CH2', {
        scope: 'COURSE',
        classGroupId: null,
        courseId: 'C1',
        course: { name: 'Matemáticas', color: null, icon: null, subject: { icon: 'calculator' } },
      });
      const { service } = setup({ latest: [postRow('P1'), postRow('P2', { channelId: 'CH2', channel: course })] });
      const [group, c] = await service.recent(parent, 5, 'st-sofia');
      expect([group.channelScope, group.targetName, group.courseColor, group.courseIcon]).toEqual(['CLASS_GROUP', '6.° A', null, null]);
      expect([c.channelScope, c.targetName, c.courseIcon]).toEqual(['COURSE', 'Matemáticas', 'calculator']);
      expect(c.courseColor).toEqual(expect.any(String));
    });
  });
});
