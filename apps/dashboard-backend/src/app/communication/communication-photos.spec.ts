import { noMentions } from './test-mentions';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { ChannelsService } from './channels.service';
import { DirectService } from './direct.service';

/**
 * PPL-001-S06 (FR .12), amended by COM-006 BR .1–.3: communication carries no picture except the direct
 * messages' `imageUrl` (a signed URL the caller may see), resolved by one file, `direct-avatars.ts`
 * (tested in `direct-avatars.spec.ts`). Channels, the inbox and every other file still carry names and ids only.
 */

const STUDENT_PHOTO = 'profile-photos/students/st-1/100.jpg';
const STUDENT_IMAGE = 'avatars/u-student/1.png';
const LEAK = { image: STUDENT_IMAGE, photoKey: STUDENT_PHOTO, photoUpdatedAt: new Date() };

/** The one communication file that may read or sign a picture (COM-006 BR .3). */
const AVATAR_RESOLVER = 'direct-avatars.ts';

describe('communication source (FR-PPL-001.12, BR-COM-006.3)', () => {
  const sources = readdirSync(__dirname)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))
    // An import path may name the resolver; only code counts.
    .map((f) => ({ f, text: readFileSync(join(__dirname, f), 'utf8').replace(/^import .*$/gm, '') }));

  it('never reads, selects or signs an image, photo key or avatar, except in the direct-messages resolver', () => {
    const offenders = sources
      .filter(({ f, text }) => f !== AVATAR_RESOLVER && /\b(image|photoKey|photoUpdatedAt|getSignedUrl|presign\w*|avatar\w*)\b/i.test(text))
      .map((s) => s.f);
    expect(offenders).toEqual([]);
  });

  it('keeps the resolver as the single place that does', () => {
    const resolver = sources.find((s) => s.f === AVATAR_RESOLVER);
    expect(resolver?.text).toMatch(/photoKey/);
    const users = sources.filter(({ f, text }) => f !== AVATAR_RESOLVER && /\bDirectAvatarsService\b/.test(text)).map((s) => s.f);
    expect(users.sort()).toEqual(['communication.module.ts', 'direct.service.ts']);
  });

  it('never embeds a whole user or student row', () => {
    const offenders = sources.filter(({ text }) => /\b(user|users|student|students|author|sender|staffUser|parentUser|threadUser)\s*:\s*true\b/.test(text)).map((s) => s.f);
    expect(offenders).toEqual([]);
  });
});

/** Every key anywhere in a value, to prove none of them is a picture. */
function keys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keys(v, out));
  else if (value && typeof value === 'object' && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keys(v, out);
    }
  }
  return out;
}

function expectNoPicture(payload: unknown, prismaCalls: unknown[][]) {
  const text = JSON.stringify(payload);
  expect(text).not.toContain(STUDENT_PHOTO);
  expect(text).not.toContain(STUDENT_IMAGE);
  for (const k of ['image', 'photoKey', 'photoUpdatedAt', 'photoConsent']) expect(keys(payload).has(k)).toBe(false);
  // Nor does any query ask the database for one.
  for (const k of ['image', 'photoKey', 'photoUpdatedAt']) expect(keys(prismaCalls).has(k)).toBe(false);
}

const user = (userId: string, role: string) => ({ userId, role, organizationId: 'org-1' }) as never;
const person = (id: string) => ({ id, name: id, firstName: id, lastName: '', ...LEAK });

describe('channel payloads (FR-PPL-001.12)', () => {
  const placement = { organizationId: 'org-1', schoolId: 'S1', classGroup: { studyPlanId: 'P1' }, classGroupId: 'G1', courseEnrollments: [{ courseId: 'C1' }] };
  const channel = {
    id: 'CH1', organizationId: 'org-1', scope: 'CLASS_GROUP', schoolId: 'S1', studyPlanId: null, classGroupId: 'G1', courseId: null,
    name: '6.° A', description: '', audienceStudents: true, audienceParents: true, studentsCanReply: true, parentsCanReply: true,
    replyVisibility: 'PUBLIC', archivedAt: null, createdById: 'u-teacher', organization: { name: 'Org' }, school: { name: 'Escuela' },
    studyPlan: null, classGroup: { name: '6.° A' }, course: null, assignment: null,
  };
  // The fakes ignore `select` and hand back the leaky rows, so only the service's own mapping keeps them out.
  const prisma = {
    teacher: { findFirst: jest.fn(async () => null) },
    student: { findMany: jest.fn(async () => [placement]) },
    parent: { findMany: jest.fn(async () => []) },
    channel: { findUnique: jest.fn(async () => channel), count: jest.fn(async () => 0) },
    channelPost: {
      findFirst: jest.fn(async () => ({ id: 'P1', requiresConfirmation: false })),
      findMany: jest.fn(async () => [
        { id: 'P1', body: 'Hola', createdAt: new Date(), requiresConfirmation: false, pinned: false, authorId: 'u-teacher', author: person('u-teacher'), reads: [] },
      ]),
    },
    channelReply: {
      groupBy: jest.fn(async () => [{ postId: 'P1', _count: { _all: 1 } }]),
      findMany: jest.fn(async () => [
        { id: 'R1', body: 'Gracias', createdAt: new Date(), authorId: 'u-student', author: person('u-student'), threadUserId: null, threadUser: person('u-student') },
      ]),
    },
    user: { findMany: jest.fn(async () => []) },
  };
  const service = new ChannelsService(prisma as never, noMentions);
  const calls = () => Object.values(prisma).flatMap((m) => Object.values(m).flatMap((fn) => (fn as jest.Mock).mock.calls));

  it('carries no picture in a channel, its posts or its replies, for a classmate, a guardian or a teacher', async () => {
    for (const viewer of [user('u-student', 'STUDENT'), user('u-parent', 'PARENT')]) {
      const detail = await service.get(viewer, 'CH1');
      const replies = await service.replies(viewer, 'CH1', 'P1');
      expect(detail.posts).toHaveLength(1);
      expect(replies[0].replies[0].author).toEqual({ id: 'u-student', name: 'u-student' });
      expectNoPicture([detail, replies], calls());
    }
  });
});

describe('direct payloads (FR-PPL-001.12)', () => {
  // No resolver is wired, so nothing may reach the payload from the (leaky) rows: only the resolver adds `imageUrl`.
  it('copies no raw picture, key or consent from a row into a conversation, its messages or its counterpart', async () => {
    const conversation = {
      id: 'D1', organizationId: 'org-1', kind: 'TEACHER', staffUserId: 'u-teacher', parentUserId: 'u-parent', studentId: 'st-1',
      staffLastReadAt: null, parentLastReadAt: null, lastMessageAt: new Date(), createdAt: new Date(), school: null, category: null,
      staffUser: person('u-teacher'), parentUser: person('u-parent'), student: { id: 'st-1', firstName: 'Ana', fatherName: 'Pérez', ...LEAK }, messages: [],
    };
    const prisma = {
      directConversation: { findFirst: jest.fn(async () => conversation), update: jest.fn(async () => conversation), findMany: jest.fn(async () => [conversation]) },
      directMessage: {
        findMany: jest.fn(async () => [{ id: 'M1', body: 'Hola', senderId: 'u-teacher', createdAt: new Date(), sender: person('u-teacher') }]),
        count: jest.fn(async () => 0),
        findFirst: jest.fn(async () => null),
      },
      directConversationReport: { count: jest.fn(async () => 0) },
      teacher: { findFirst: jest.fn(async () => ({ officeHours: null })), findMany: jest.fn(async () => []) },
      course: { findMany: jest.fn(async () => []) },
      student: { count: jest.fn(async () => 1) },
      parent: { count: jest.fn(async () => 1) },
    };
    const service = new DirectService(prisma as never, noMentions);
    const viewer = user('u-parent', 'PARENT');
    const detail = await service.get(viewer, 'D1');
    const list = await service.list(viewer);
    expect(detail.messages).toHaveLength(1);
    const calls = Object.values(prisma).flatMap((m) => Object.values(m).flatMap((fn) => (fn as jest.Mock).mock.calls));
    expectNoPicture([detail, list], calls);
  });
});
