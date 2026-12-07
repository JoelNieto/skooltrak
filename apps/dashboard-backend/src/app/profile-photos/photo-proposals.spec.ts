// Serve the auth guards/decorators and the avatar service from source (the `@/auth` barrel loads
// better-auth's ESM build) and stub the heavy collaborators.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/users/avatar.service'),
  AuthService: class {},
  OnboardingStep: {},
  sendUserInvitation: jest.fn(),
}));
jest.mock('@/api-contracts', () => ({
  ...jest.requireActual('../../../../../libs/api-contracts/src/lib/pagination-meta.dto'),
  FetchDataQueryDto: class {},
}));
jest.mock('@/shared', () => ({
  ...jest.requireActual('../../../../../libs/shared/src/lib/app-link'),
  TransformDateToNoon: () => () => undefined,
}));
jest.mock('../communication/channel-audience', () => ({ audienceMembers: jest.fn(), channelStudentWhere: jest.fn() }));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
jest.mock('@generated/prisma', () => ({ PrismaClient: class {}, Prisma: {} }));
jest.mock('bcrypt', () => ({}));
jest.mock('qrcode', () => ({}));
jest.mock('../grades/grades.service', () => ({ GradesService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { Perm, PermissionsGuard } from '@/auth';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
// Deep import on purpose: the `@/auth` barrel pulls in better-auth's ESM build.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { AvatarService, PHOTO_INVALID, PHOTO_KEY_INVALID } from '../../../../../libs/auth/src/lib/users/avatar.service';
import { STUDENT_DENIED } from '../students/students.service';
import { PhotoProposalsController } from './photo-proposals.controller';
import { PhotoProposalsService, PROPOSAL_DENIED, PROPOSAL_REVIEWED, proposalPrefix, REASON_MAX } from './photo-proposals.service';
import { StudentPhotosController } from './student-photos.controller';

/**
 * PPL-001-S05: a guardian proposes a photo for their child; reviewers approve or reject it.
 * Org 1: Ana (official photo, consent PENDING) has guardian par-u-parent (user u-parent); Bob's guardian is u-parent-bob.
 */
type Row = {
  id: string;
  organizationId: string;
  studentId: string;
  parentId: string;
  photoKey: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason: string | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
};

const ANA_PHOTO = 'profile-photos/students/ana/100.jpg';
const PROPOSAL = 'profile-photos/proposals/ana/par-u-parent/200.png';
const NEW_OFFICIAL = 'profile-photos/students/ana/999.png';

function fakeDb() {
  let seq = 0;
  const students: Record<string, { organizationId: string; photoKey: string | null; photoUpdatedAt: Date | null; consent: string | null; firstName: string; fatherName: string; parentUserIds: string[] }> = {
    ana: { organizationId: 'org-1', photoKey: ANA_PHOTO, photoUpdatedAt: null, consent: 'PENDING', firstName: 'Ana', fatherName: 'Méndez', parentUserIds: ['u-parent', 'u-parent2'] },
    bob: { organizationId: 'org-1', photoKey: null, photoUpdatedAt: null, consent: null, firstName: 'Bob', fatherName: 'Ruiz', parentUserIds: ['u-parent-bob'] },
    far: { organizationId: 'org-2', photoKey: null, photoUpdatedAt: null, consent: null, firstName: 'Far', fatherName: 'Away', parentUserIds: ['u-parent-far'] },
  };
  const parents: Record<string, { firstName: string; fatherName: string; userId: string }> = {
    'par-u-parent': { firstName: 'Mara', fatherName: 'Pérez', userId: 'u-parent' },
    'par-u-parent2': { firstName: 'Marco', fatherName: 'Pérez', userId: 'u-parent2' },
  };
  const rows: Row[] = [];
  const notifications: Record<string, unknown>[] = [];
  const state = { failNotification: false };

  const project = (r: Row, select?: any) => {
    const parent = parents[r.parentId] ?? { firstName: 'X', fatherName: 'Y', userId: r.parentId.replace('par-', '') };
    return {
      ...r,
      student: { id: r.studentId, ...students[r.studentId] },
      parent: { id: r.parentId, ...parent },
    };
  };
  const matches = (r: Row, where: any) =>
    Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'in' in (v as object) ? (v as { in: string[] }).in.includes((r as any)[k]) : (r as any)[k] === v));

  const proposal = {
    findMany: jest.fn(async ({ where, skip = 0, take = 100 }: any) => rows.filter((r) => matches(r, where)).slice(skip, skip + take).map((r) => project(r))),
    findFirst: jest.fn(async ({ where }: any) => [...rows].reverse().find((r) => matches(r, where)) ?? null),
    findUnique: jest.fn(async ({ where }: any) => {
      const r = rows.find((x) => x.id === where.id);
      return r ? project(r) : null;
    }),
    findUniqueOrThrow: jest.fn(async ({ where }: any) => project(rows.find((x) => x.id === where.id)!)),
    count: jest.fn(async ({ where }: any) => rows.filter((r) => matches(r, where)).length),
    create: jest.fn(async ({ data }: any) => {
      const row: Row = { id: `pp-${++seq}`, rejectionReason: null, reviewedById: null, reviewedAt: null, createdAt: new Date(2026, 11, 1, 0, 0, seq), ...data };
      rows.push(row);
      return row;
    }),
    deleteMany: jest.fn(async ({ where }: any) => {
      const gone = rows.filter((r) => matches(r, where));
      gone.forEach((r) => rows.splice(rows.indexOf(r), 1));
      return { count: gone.length };
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const hit = rows.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    }),
  };
  const prisma: any = {
    student: {
      findUnique: jest.fn(async ({ where, select }: any) => {
        const s = students[where.id];
        if (!s) return null;
        const userId = select.parents?.where?.userId;
        return {
          organizationId: s.organizationId,
          photoKey: s.photoKey,
          parents: select.parents ? s.parentUserIds.filter((u) => u === userId).map((u) => ({ id: `par-${u}` })) : undefined,
        };
      }),
      update: jest.fn(async ({ where, data }: any) => Object.assign(students[where.id], data)),
    },
    studentPhotoProposal: proposal,
    notification: {
      findMany: jest.fn(async ({ where }: any) => notifications.filter((n) => where.relatedId.in.includes(n['relatedId']) && n['type'] === where.type)),
      create: jest.fn(async ({ data }: any) => {
        if (state.failNotification) throw new Error('db down');
        notifications.push(data);
        return data;
      }),
    },
    $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg))),
  };
  return { prisma, rows, students, notifications, state };
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const callers = {
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  guardian2: { userId: 'u-parent2', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  // Parents can span organizations: the session org is not the child's.
  guardianOtherSession: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-9', permissions: [Perm.VIEW_STUDENTS] },
  unlinkedParent: { userId: 'u-parent-bob', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  teacher: { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  self: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  otherOrgParent: { userId: 'u-parent-far', role: 'PARENT', organizationId: 'org-2', permissions: [Perm.VIEW_STUDENTS] },
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  otherOrgAdmin: { userId: 'u-admin2', role: 'ORG_ADMIN', organizationId: 'org-2' },
  photoManager: { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.MANAGE_PROFILE_PHOTOS] },
  staff: { userId: 'u-sec2', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.MANAGE_STUDENTS] },
} satisfies Record<string, Caller>;

const config = {
  get: (key: string) =>
    ({
      CLOUDFLARE_R2_ENDPOINT: 'https://r2.example.test',
      CLOUDFLARE_R2_ACCESS_KEY_ID: 'key',
      CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secret',
      CLOUDFLARE_R2_BUCKET: 'bucket',
    })[key],
};
const JPG = { mimeType: 'image/jpeg', size: 200_000 };

function build(user: Caller) {
  const db = fakeDb();
  const avatars = new AvatarService(db.prisma as never, config as never);
  jest.spyOn(avatars, 'getPhotoUrl').mockImplementation(async (key) => `photo:${key}`);
  const deletePhoto = jest.spyOn(avatars, 'deletePhoto').mockResolvedValue();
  const copyPhoto = jest.spyOn(avatars, 'copyPhoto').mockResolvedValue(NEW_OFFICIAL);
  const service = new PhotoProposalsService(db.prisma as never, avatars, { user: { permissions: [], ...user } } as never);
  return { ...db, service, avatars, deletePhoto, copyPhoto };
}

const seed = (rows: Row[], over: Partial<Row> = {}) => {
  const row: Row = {
    id: `seed-${rows.length + 1}`,
    organizationId: 'org-1',
    studentId: 'ana',
    parentId: 'par-u-parent',
    photoKey: PROPOSAL,
    status: 'PENDING',
    rejectionReason: null,
    reviewedById: null,
    reviewedAt: null,
    createdAt: new Date(2026, 11, 2),
    ...over,
  };
  rows.push(row);
  return row;
};

describe('photo proposal — upload URL', () => {
  it('is issued to a guardian of the student under the proposals prefix, signed for size and type', async () => {
    const { service } = build(callers.guardian);
    const { uploadUrl, storageKey } = await service.createUploadUrl('ana', JPG.mimeType, JPG.size);
    expect(storageKey).toMatch(/^profile-photos\/proposals\/ana\/par-u-parent\/\d+\.jpg$/);
    expect(new URL(uploadUrl).searchParams.get('X-Amz-SignedHeaders')).toContain('content-length');
  });

  it('serves a guardian whose session is in another organization of the child', async () => {
    const { service } = build(callers.guardianOtherSession);
    await expect(service.createUploadUrl('ana', JPG.mimeType, JPG.size)).resolves.toBeDefined();
  });

  it.each([
    ['a parent not linked to the student', callers.unlinkedParent],
    ['a teacher', callers.teacher],
    ['the student', callers.self],
    ['an admin who is not a guardian', callers.admin],
    ['a parent of another organization', callers.otherOrgParent],
  ])('is refused to %s', async (_who, caller) => {
    const { service } = build(caller);
    await expect(service.createUploadUrl('ana', JPG.mimeType, JPG.size)).rejects.toEqual(expect.objectContaining({ status: 403, message: STUDENT_DENIED }));
  });

  it('refuses an unknown student', async () => {
    await expect(build(callers.guardian).service.createUploadUrl('nope', JPG.mimeType, JPG.size)).rejects.toEqual(expect.objectContaining({ status: 403 }));
  });

  it.each([
    ['a GIF', 'image/gif', 100],
    ['more than 5 MB', 'image/png', 5 * 1024 * 1024 + 1],
    ['an empty file', 'image/png', 0],
  ])('refuses %s with the photo message', async (_what, mimeType, size) => {
    await expect(build(callers.guardian).service.createUploadUrl('ana', mimeType, size)).rejects.toEqual(
      expect.objectContaining({ status: 400, message: PHOTO_INVALID }),
    );
  });
});

describe('photo proposal — propose', () => {
  it('creates a pending proposal for the child, in the child organization', async () => {
    const { service, rows } = build(callers.guardian);
    const view = await service.propose('ana', PROPOSAL);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ organizationId: 'org-1', studentId: 'ana', parentId: 'par-u-parent', photoKey: PROPOSAL, status: 'PENDING' });
    expect(view).toMatchObject({ status: 'PENDING', previewUrl: `photo:${PROPOSAL}` });
  });

  it.each([
    ['another guardian prefix', 'profile-photos/proposals/ana/par-u-parent2/1.png'],
    ['another student prefix', 'profile-photos/proposals/bob/par-u-parent/1.png'],
    ["the student's official prefix", 'profile-photos/students/ana/1.png'],
    ['a nested path', 'profile-photos/proposals/ana/par-u-parent/x/1.png'],
    ['a traversal', 'profile-photos/proposals/ana/par-u-parent/../1.png'],
    ['a wrong extension', 'profile-photos/proposals/ana/par-u-parent/1.gif'],
    ['nothing', undefined as unknown as string],
  ])('refuses a key under %s', async (_what, key) => {
    const { service, rows } = build(callers.guardian);
    await expect(service.propose('ana', key)).rejects.toEqual(expect.objectContaining({ status: 400, message: PHOTO_KEY_INVALID }));
    expect(rows).toHaveLength(0);
  });

  it.each([
    ['a parent not linked to the student', callers.unlinkedParent],
    ['a teacher', callers.teacher],
    ['the student', callers.self],
    ['a parent of another organization', callers.otherOrgParent],
  ])('refuses %s', async (_who, caller) => {
    const { service, rows } = build(caller);
    await expect(service.propose('ana', PROPOSAL)).rejects.toEqual(expect.objectContaining({ status: 403 }));
    expect(rows).toHaveLength(0);
  });

  it('replaces the guardian pending proposal: one pending per guardian and child, the old object deleted', async () => {
    const { service, rows, deletePhoto } = build(callers.guardian);
    await service.propose('ana', PROPOSAL);
    const second = 'profile-photos/proposals/ana/par-u-parent/300.webp';
    await service.propose('ana', second);
    expect(rows.filter((r) => r.status === 'PENDING')).toHaveLength(1);
    expect(rows).toHaveLength(1);
    expect(rows[0].photoKey).toBe(second);
    expect(deletePhoto).toHaveBeenCalledWith(PROPOSAL);
    expect(deletePhoto).not.toHaveBeenCalledWith(second);
  });

  it('keeps reviewed proposals as history and other guardians pending proposals', async () => {
    const { service, rows } = build(callers.guardian);
    const reviewed = seed(rows, { status: 'REJECTED', photoKey: 'profile-photos/proposals/ana/par-u-parent/1.png' });
    const other = seed(rows, { parentId: 'par-u-parent2', photoKey: 'profile-photos/proposals/ana/par-u-parent2/1.png' });
    await service.propose('ana', PROPOSAL);
    expect(rows).toContain(reviewed);
    expect(rows).toContain(other);
    expect(rows.filter((r) => r.status === 'PENDING' && r.parentId === 'par-u-parent')).toHaveLength(1);
  });

  it('does not delete the object when the same key is sent again', async () => {
    const { service, deletePhoto } = build(callers.guardian);
    await service.propose('ana', PROPOSAL);
    await service.propose('ana', PROPOSAL);
    expect(deletePhoto).not.toHaveBeenCalled();
  });
});

describe('photo proposal — mine (visibility of previews)', () => {
  it('returns null when the guardian never proposed', async () => {
    expect(await build(callers.guardian).service.mine('ana')).toEqual({ proposal: null });
  });

  it('returns the latest proposal with a preview while pending', async () => {
    const { service, rows } = build(callers.guardian);
    seed(rows, { status: 'REJECTED', rejectionReason: 'Borrosa', createdAt: new Date(2026, 11, 1) });
    seed(rows, { createdAt: new Date(2026, 11, 3) });
    const { proposal } = await service.mine('ana');
    expect(proposal).toMatchObject({ status: 'PENDING', previewUrl: `photo:${PROPOSAL}` });
  });

  it('returns the reason of a rejected proposal and no preview (the object is gone)', async () => {
    const { service, rows } = build(callers.guardian);
    seed(rows, { status: 'REJECTED', rejectionReason: 'Borrosa' });
    expect((await service.mine('ana')).proposal).toMatchObject({ status: 'REJECTED', rejectionReason: 'Borrosa', previewUrl: null });
  });

  it("never shows another guardian's proposal", async () => {
    const { service, rows } = build(callers.guardian2);
    seed(rows);
    expect(await service.mine('ana')).toEqual({ proposal: null });
  });

  it.each([
    ['unlinked parent', callers.unlinkedParent],
    ['teacher', callers.teacher],
    ['student', callers.self],
    ['admin', callers.admin],
  ])('is refused to a %s', async (_who, caller) => {
    await expect(build(caller).service.mine('ana')).rejects.toEqual(expect.objectContaining({ status: 403 }));
  });
});

describe('photo proposal — review queue', () => {
  it.each([
    ['an admin', callers.admin],
    ['a custom role with MANAGE_PROFILE_PHOTOS', callers.photoManager],
  ])('lists the pending proposals of the organization for %s, with both photos', async (_who, caller) => {
    const { service, rows } = build(caller);
    seed(rows);
    seed(rows, { status: 'APPROVED', photoKey: 'profile-photos/proposals/ana/par-u-parent/old.png' });
    seed(rows, { organizationId: 'org-2', studentId: 'far', parentId: 'par-far' });
    const page = await service.list({ page: 1, pageSize: 10, skip: 0 } as never);
    expect(page.meta.total).toBe(1);
    expect(page.data).toHaveLength(1);
    expect(page.data[0]).toMatchObject({
      status: 'PENDING',
      student: { id: 'ana', name: 'Ana Méndez' },
      guardian: { id: 'par-u-parent', name: 'Mara Pérez' },
      previewUrl: `photo:${PROPOSAL}`,
      currentPhotoUrl: `photo:${ANA_PHOTO}`,
    });
    expect(page.data[0].createdAt).toBeInstanceOf(Date);
  });

  it('has no current photo for a student without one', async () => {
    const { service, rows } = build(callers.admin);
    seed(rows, { studentId: 'bob', parentId: 'par-u-parent-bob' });
    expect((await service.list({ page: 1, pageSize: 10, skip: 0 } as never)).data[0].currentPhotoUrl).toBeNull();
  });

  it('paginates', async () => {
    const { service, rows } = build(callers.admin);
    for (let i = 0; i < 3; i++) seed(rows);
    const page = await service.list({ page: 2, pageSize: 2, skip: 2 } as never);
    expect(page.data).toHaveLength(1);
    expect(page.meta).toMatchObject({ total: 3, page: 2, totalPages: 2, hasPreviousPage: true });
  });

  it('lists only the caller organization and refuses an unknown status', async () => {
    const { service, rows } = build(callers.otherOrgAdmin);
    seed(rows);
    expect((await service.list({ page: 1, pageSize: 10, skip: 0 } as never)).data).toHaveLength(0);
    await expect(service.list({ page: 1, pageSize: 10, skip: 0 } as never, 'ALL')).rejects.toEqual(expect.objectContaining({ status: 400 }));
  });

  it.each([
    ['staff without MANAGE_PROFILE_PHOTOS', callers.staff],
    ['a teacher', callers.teacher],
    ['a guardian', callers.guardian],
    ['a guardian holding the permission', { ...callers.guardian, permissions: [Perm.MANAGE_PROFILE_PHOTOS] }],
    ['the student', callers.self],
  ])('is refused to %s', async (_who, caller) => {
    await expect(build(caller).service.list({ page: 1, pageSize: 10, skip: 0 } as never)).rejects.toEqual(expect.objectContaining({ status: 403, message: PROPOSAL_DENIED }));
  });

  it('keeps the review routes behind MANAGE_PROFILE_PHOTOS', () => {
    expect(Reflect.getMetadata('requiredPermissions', PhotoProposalsController)).toEqual([Perm.MANAGE_PROFILE_PHOTOS]);
  });
});

describe('photo proposal — approve', () => {
  it('makes it the official photo under the student prefix, records the approver, deletes the previous photo and the proposal object', async () => {
    const { service, rows, students, copyPhoto, deletePhoto, prisma } = build(callers.admin);
    const row = seed(rows);
    const view = await service.approve(row.id);
    expect(copyPhoto).toHaveBeenCalledWith(PROPOSAL, 'profile-photos/students/ana/');
    expect(students['ana'].photoKey).toBe(NEW_OFFICIAL);
    expect(students['ana'].photoKey!.startsWith('profile-photos/students/ana/')).toBe(true);
    expect(students['ana'].photoUpdatedAt).toBeInstanceOf(Date);
    expect(row).toMatchObject({ status: 'APPROVED', reviewedById: 'u-admin', reviewedAt: expect.any(Date) });
    expect(deletePhoto).toHaveBeenCalledWith(ANA_PHOTO);
    expect(deletePhoto).toHaveBeenCalledWith(PROPOSAL);
    expect(view).toMatchObject({ status: 'APPROVED', previewUrl: null });
    expect(prisma.student.update).toHaveBeenCalledTimes(1);
  });

  it('does not touch the consent', async () => {
    const { service, rows, students, prisma } = build(callers.photoManager);
    students['ana'].consent = 'DENIED';
    await service.approve(seed(rows).id);
    expect(students['ana'].consent).toBe('DENIED');
    expect(prisma.student.update.mock.calls[0][0].data).not.toHaveProperty('photoConsent');
    expect(Object.keys(prisma.student.update.mock.calls[0][0].data).sort()).toEqual(['photoKey', 'photoUpdatedAt']);
  });

  it('works for a student without an official photo (nothing to delete but the proposal)', async () => {
    const { service, rows, deletePhoto } = build(callers.admin);
    await service.approve(seed(rows, { studentId: 'bob', parentId: 'par-u-parent-bob', photoKey: 'profile-photos/proposals/bob/par-u-parent-bob/1.png' }).id);
    expect(deletePhoto).toHaveBeenCalledTimes(1);
  });

  it('notifies the guardian, deep-linking to the child profile', async () => {
    const { service, rows, notifications } = build(callers.admin);
    const row = seed(rows);
    await service.approve(row.id);
    expect(notifications).toEqual([
      expect.objectContaining({
        recipientId: 'u-parent',
        type: 'PHOTO_PROPOSAL_REVIEWED',
        message: 'Aprobamos la foto de Ana Méndez.',
        relatedId: row.id,
        organizationId: 'org-1',
        studentId: 'ana',
        link: '/students/ana?org=org-1',
      }),
    ]);
  });

  it('still approves when the notification fails', async () => {
    const { service, rows, students, state } = build(callers.admin);
    state.failNotification = true;
    const row = seed(rows);
    await expect(service.approve(row.id)).resolves.toMatchObject({ status: 'APPROVED' });
    expect(row.status).toBe('APPROVED');
    expect(students['ana'].photoKey).toBe(NEW_OFFICIAL);
  });

  it('leaves the proposal pending and the photo unchanged when the copy fails', async () => {
    const { service, rows, students, copyPhoto } = build(callers.admin);
    copyPhoto.mockRejectedValue(new Error('r2 down'));
    const row = seed(rows);
    await expect(service.approve(row.id)).rejects.toEqual(expect.objectContaining({ status: 500 }));
    expect(row.status).toBe('PENDING');
    expect(students['ana'].photoKey).toBe(ANA_PHOTO);
  });

  it('answers 409 to a proposal that was already reviewed and changes nothing', async () => {
    const { service, rows, copyPhoto, notifications } = build(callers.admin);
    const row = seed(rows, { status: 'REJECTED' });
    await expect(service.approve(row.id)).rejects.toEqual(expect.objectContaining({ status: 409, message: PROPOSAL_REVIEWED }));
    expect(copyPhoto).not.toHaveBeenCalled();
    expect(notifications).toHaveLength(0);
  });

  it('cleans up the copy and answers 409 when another reviewer got there first', async () => {
    const { service, rows, deletePhoto, prisma } = build(callers.admin);
    const row = seed(rows);
    prisma.studentPhotoProposal.updateMany.mockImplementationOnce(async () => ({ count: 0 }));
    await expect(service.approve(row.id)).rejects.toEqual(expect.objectContaining({ status: 409 }));
    expect(deletePhoto).toHaveBeenCalledWith(NEW_OFFICIAL);
    expect(prisma.student.update).not.toHaveBeenCalled();
  });

  it.each([
    ['an admin of another organization', callers.otherOrgAdmin],
    ['staff without MANAGE_PROFILE_PHOTOS', callers.staff],
    ['a teacher', callers.teacher],
    ['the proposing guardian', callers.guardian],
    ['the student', callers.self],
  ])('is refused to %s', async (_who, caller) => {
    const { service, rows, students, copyPhoto } = build(caller);
    const row = seed(rows);
    await expect(service.approve(row.id)).rejects.toEqual(expect.objectContaining({ status: 403, message: PROPOSAL_DENIED }));
    expect(row.status).toBe('PENDING');
    expect(students['ana'].photoKey).toBe(ANA_PHOTO);
    expect(copyPhoto).not.toHaveBeenCalled();
  });

  it('refuses an unknown proposal', async () => {
    await expect(build(callers.admin).service.approve('nope')).rejects.toEqual(expect.objectContaining({ status: 403 }));
  });
});

describe('photo proposal — reject', () => {
  it('stores the reason and the reviewer, deletes the proposal object and keeps the official photo', async () => {
    const { service, rows, students, deletePhoto } = build(callers.photoManager);
    const row = seed(rows);
    const view = await service.reject(row.id, '  Sale borrosa  ');
    expect(row).toMatchObject({ status: 'REJECTED', rejectionReason: 'Sale borrosa', reviewedById: 'u-sec', reviewedAt: expect.any(Date) });
    expect(deletePhoto).toHaveBeenCalledWith(PROPOSAL);
    expect(students['ana'].photoKey).toBe(ANA_PHOTO);
    expect(view).toMatchObject({ status: 'REJECTED', rejectionReason: 'Sale borrosa', previewUrl: null });
  });

  it('works without a reason', async () => {
    const { service, rows } = build(callers.admin);
    const row = seed(rows);
    await service.reject(row.id);
    expect(row).toMatchObject({ status: 'REJECTED', rejectionReason: null });
  });

  it('notifies the guardian with the reason', async () => {
    const { service, rows, notifications } = build(callers.admin);
    await service.reject(seed(rows).id, 'Sale borrosa');
    expect(notifications[0]).toMatchObject({
      recipientId: 'u-parent',
      message: 'No pudimos usar la foto de Ana Méndez. Motivo: Sale borrosa',
      link: '/students/ana?org=org-1',
    });
  });

  it('notifies without a reason line when none was given', async () => {
    const { service, rows, notifications } = build(callers.admin);
    await service.reject(seed(rows).id);
    expect(notifications[0]).toMatchObject({ message: 'No pudimos usar la foto de Ana Méndez.' });
  });

  it('still rejects when the notification fails', async () => {
    const { service, rows, state } = build(callers.admin);
    state.failNotification = true;
    const row = seed(rows);
    await expect(service.reject(row.id, 'x')).resolves.toMatchObject({ status: 'REJECTED' });
    expect(row.status).toBe('REJECTED');
  });

  it('refuses a reason over the limit', async () => {
    const { service, rows } = build(callers.admin);
    const row = seed(rows);
    await expect(service.reject(row.id, 'x'.repeat(REASON_MAX + 1))).rejects.toEqual(expect.objectContaining({ status: 400 }));
    expect(row.status).toBe('PENDING');
  });

  it('answers 409 to a reviewed proposal, never notifying twice', async () => {
    const { service, rows, notifications } = build(callers.admin);
    const row = seed(rows);
    await service.reject(row.id, 'x');
    await expect(service.reject(row.id, 'y')).rejects.toEqual(expect.objectContaining({ status: 409, message: PROPOSAL_REVIEWED }));
    await expect(service.approve(row.id)).rejects.toEqual(expect.objectContaining({ status: 409 }));
    expect(notifications).toHaveLength(1);
    expect(row.rejectionReason).toBe('x');
  });

  it.each([
    ['an admin of another organization', callers.otherOrgAdmin],
    ['staff without MANAGE_PROFILE_PHOTOS', callers.staff],
    ['the proposing guardian', callers.guardian],
  ])('is refused to %s', async (_who, caller) => {
    const { service, rows } = build(caller);
    const row = seed(rows);
    await expect(service.reject(row.id, 'x')).rejects.toEqual(expect.objectContaining({ status: 403 }));
    expect(row.status).toBe('PENDING');
  });
});

describe('photo proposal — prefix helper', () => {
  it('keeps proposals apart from official photos', () => {
    expect(proposalPrefix('ana', 'p1')).toBe('profile-photos/proposals/ana/p1/');
    expect(proposalPrefix('ana', 'p1').startsWith('profile-photos/students/')).toBe(false);
  });
});

describe('guardian-facing photo routes — PermissionsGuard metadata', () => {
  const GUARDIAN_ROUTES = ['photoUrls', 'proposalUploadUrl', 'propose', 'myProposal', 'getPhoto'] as const;
  // The seeded PARENT role: VIEW_GRADES, no VIEW_STUDENTS (prisma/scripts/seed-roles-permissions.ts).
  const seededParent = { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_GRADES] };
  const seededStudent = { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.VIEW_GRADES] };

  function guardFor(route: keyof StudentPhotosController, user: object) {
    const proto = StudentPhotosController.prototype;
    const context = {
      getType: () => 'http',
      getHandler: () => proto[route],
      getClass: () => StudentPhotosController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    };
    return () => new PermissionsGuard(new Reflector()).canActivate(context as never);
  }

  it.each(GUARDIAN_ROUTES)('%s: a guardian with only VIEW_GRADES passes the guard', (route) => {
    expect(guardFor(route, seededParent)()).toBe(true);
  });

  it.each(GUARDIAN_ROUTES)('%s: a caller with neither VIEW_STUDENTS nor VIEW_GRADES is refused', (route) => {
    expect(guardFor(route, { ...seededParent, permissions: [Perm.VIEW_COURSES] })).toThrow(ForbiddenException);
  });

  it('a STUDENT-role caller reaches GET :id/photo', () => {
    expect(guardFor('getPhoto', seededStudent)()).toBe(true);
  });

  it('the staff-only routes keep their permissions and refuse a guardian', () => {
    const proto = StudentPhotosController.prototype;
    for (const route of ['uploadUrl', 'setPhoto', 'removePhoto'] as const) {
      expect(Reflect.getMetadata('requiredPermissions', proto[route])).toEqual([Perm.MANAGE_PROFILE_PHOTOS]);
      expect(guardFor(route, seededParent)).toThrow(ForbiddenException);
    }
    expect(Reflect.getMetadata('requiredPermissions', proto.recordConsent)).toEqual([Perm.MANAGE_STUDENTS]);
    expect(guardFor('recordConsent', seededParent)).toThrow(ForbiddenException);
  });

  it('the service still refuses an unlinked parent holding only VIEW_GRADES', async () => {
    const unlinked = { ...callers.unlinkedParent, permissions: [Perm.VIEW_GRADES] };
    const { service } = build(unlinked);
    await expect(service.createUploadUrl('ana', JPG.mimeType, JPG.size)).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
    await expect(service.propose('ana', PROPOSAL)).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
    await expect(service.mine('ana')).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
  });
});
