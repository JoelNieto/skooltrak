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
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {}, PaginatedResponseDto: class {} }));
jest.mock('@/shared', () => ({ TransformDateToNoon: () => () => undefined }));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
jest.mock('@generated/prisma', () => ({ PrismaClient: class {}, Prisma: {} }));
jest.mock('bcrypt', () => ({}));
jest.mock('qrcode', () => ({}));
jest.mock('../grades/grades.service', () => ({ GradesService: class {} }));

import { ForbiddenException } from '@nestjs/common';
import { Perm } from '@/auth';
// Deep import on purpose: the `@/auth` barrel pulls in better-auth's ESM build.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { AvatarService, PHOTO_INVALID } from '../../../../../libs/auth/src/lib/users/avatar.service';
import { STUDENT_DENIED, StudentsService } from '../students/students.service';
import { StudentPhotoAccessService } from './student-photo-access.service';
import { CONSENT_DATE_FUTURE, CONSENT_GUARDIAN_REQUIRED, StudentPhotoConsentService } from './student-photo-consent.service';
import { StudentPhotosService } from './student-photos.service';
import { TEACHER_PHOTO_DENIED, TeacherPhotosService } from './teacher-photos.service';

/**
 * PPL-001-S03: official photos. Writes need MANAGE_PROFILE_PHOTOS (students) or the teacher
 * themself (teachers); reads follow the student-profile rows; avatars resolve per FR .9 / BR .7.
 */

// Org 1: Ana (user u-ana, official photo) is in group G1 (homeroom u-homeroom) and takes C1, taught by
// u-teacher. Her parent is u-parent. Bob (user u-bob) is a classmate. Org 2 has its own admin.
const PHOTO = 'profile-photos/students/ana/100.jpg';
const STUDENTS = [
  { id: 'ana', organizationId: 'org-1', userId: 'u-ana', photoKey: PHOTO as string | null, parentUserIds: ['u-parent'], consent: 'GRANTED' as string | null, homeroom: 'u-homeroom', courseTeachers: ['u-teacher'] },
  { id: 'bob', organizationId: 'org-1', userId: 'u-bob', photoKey: 'profile-photos/students/bob/1.png' as string | null, parentUserIds: ['u-parent-bob'], consent: 'GRANTED' as string | null, homeroom: 'u-homeroom2', courseTeachers: [] as string[] },
  { id: 'cris', organizationId: 'org-1', userId: null, photoKey: null as string | null, parentUserIds: [], consent: null as string | null, homeroom: null, courseTeachers: [] as string[] },
];
const TEACHERS = [
  { id: 'T1', organizationId: 'org-1', userId: 'u-teacher', photoKey: 'profile-photos/teachers/T1/1.png' as string | null, photoUpdatedAt: null, user: { image: 'avatars/u-teacher/1.png' } },
  { id: 'T2', organizationId: 'org-1', userId: 'u-teacher2', photoKey: null as string | null, photoUpdatedAt: null, user: { image: 'avatars/u-teacher2/1.png' } },
];
const USERS = [
  { id: 'u-ana', organizationId: 'org-1', image: 'avatars/u-ana/1.png' },
  { id: 'u-bob', organizationId: 'org-1', image: 'avatars/u-bob/1.png' },
  { id: 'u-teacher', organizationId: 'org-1', image: 'avatars/u-teacher/1.png' },
  { id: 'u-teacher2', organizationId: 'org-1', image: 'avatars/u-teacher2/1.png' },
  { id: 'u-adult', organizationId: 'org-1', image: 'avatars/u-adult/1.png' },
  { id: 'u-far', organizationId: 'org-2', image: 'avatars/u-far/1.png' },
];

/** The parent rows a `parents: { where }` select returns: a guardian is `par-<userId>`, linked to the student by user id. */
function parentRows(s: { parentUserIds: string[] }, parents?: { where: { userId?: string; id?: string } }) {
  if (!parents) return undefined;
  const { userId, id } = parents.where;
  return s.parentUserIds.filter((u) => (userId ? u === userId : `par-${u}` === id)).map((u) => ({ id: `par-${u}` }));
}
const consentOf = (s: { consent: string | null }) => (s.consent ? { status: s.consent } : null);

type Where = { id?: { in: string[] }; userId?: { in: string[] } | string; photoKey?: unknown };

function fakePrisma() {
  const students = {
    findMany: jest.fn(async ({ where, select }: { where: Where; select: any }) =>
      STUDENTS.filter(
        (s) =>
          (!where.id || where.id.in.includes(s.id)) &&
          (!where.userId || (typeof where.userId === 'string' ? s.userId === where.userId : where.userId.in.includes(s.userId as string))) &&
          (!where.photoKey || s.photoKey !== null),
      ).map((s) => ({
        id: s.id,
        organizationId: s.organizationId,
        userId: s.userId,
        photoKey: s.photoKey,
        parents: parentRows(s, select.parents),
        classGroup: select.classGroup ? { teacher: s.homeroom ? { userId: s.homeroom } : null } : undefined,
        photoConsent: consentOf(s),
      })),
    ),
    findUnique: jest.fn(async ({ where, select }: { where: { id: string }; select: any }) => {
      const s = STUDENTS.find((x) => x.id === where.id);
      if (!s) return null;
      return {
        organizationId: s.organizationId,
        userId: s.userId,
        photoKey: s.photoKey,
        parents: parentRows(s, select.parents),
        classGroup: select.classGroup ? { teacher: s.homeroom ? { userId: s.homeroom } : null } : undefined,
        photoConsent: consentOf(s),
      };
    }),
    update: jest.fn(async ({ where, data }: { where: { id: string }; data: { photoKey: string | null } }) => {
      const s = STUDENTS.find((x) => x.id === where.id)!;
      s.photoKey = data.photoKey;
      return s;
    }),
  };
  const consents = {
    upsert: jest.fn(async ({ where, create, update }: { where: { studentId: string }; create: any; update: any }) => {
      const s = STUDENTS.find((x) => x.id === where.studentId)!;
      const data = s.consent ? update : create;
      s.consent = data.status;
      return {
        status: data.status,
        grantedAt: data.grantedAt,
        grantedByParent: data.grantedByParentId ? { id: data.grantedByParentId, firstName: 'Mara', fatherName: 'Pérez' } : null,
      };
    }),
  };
  return {
    studentPhotoConsent: consents,
    student: students,
    teacher: {
      findMany: jest.fn(async ({ where }: { where: { userId: { in: string[] } } }) => TEACHERS.filter((t) => where.userId.in.includes(t.userId))),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => TEACHERS.find((t) => t.id === where.id) ?? null),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: { photoKey: string | null } }) => {
        const t = TEACHERS.find((x) => x.id === where.id)!;
        t.photoKey = data.photoKey;
        return t;
      }),
    },
    courseEnrollment: {
      findMany: jest.fn(async ({ where }: { where: { studentId: string | { in: string[] }; course: { teacher: { userId: string } } } }) =>
        STUDENTS.filter((s) => (typeof where.studentId === 'string' ? s.id === where.studentId : where.studentId.in.includes(s.id)) && s.courseTeachers.includes(where.course.teacher.userId)).map((s) => ({
          studentId: s.id,
          courseId: 'C1',
          course: { organizationId: s.organizationId },
        })),
      ),
    },
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => USERS.find((u) => u.id === where.id) ?? null),
      findMany: jest.fn(async ({ where }: { where: { id: { in: string[] }; OR?: ({ id: string } | { organizationId: string })[] } }) =>
        USERS.filter(
          (u) =>
            where.id.in.includes(u.id) &&
            (!where.OR || where.OR.some((c) => ('id' in c ? c.id === u.id : c.organizationId === u.organizationId))),
        ),
      ),
    },
  };
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const callers = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  otherOrgAdmin: { userId: 'u-admin2', role: 'ORG_ADMIN', organizationId: 'org-2' },
  // A custom role (e.g. "Secretaría") holding the permission, and one without.
  staffWithPhotos: { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.MANAGE_STUDENTS, Perm.MANAGE_PROFILE_PHOTOS] },
  staff: { userId: 'u-sec2', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.MANAGE_STUDENTS] },
  teacherOfStudent: { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.VIEW_TEACHERS] },
  homeroom: { userId: 'u-homeroom', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  unrelatedTeacher: { userId: 'u-teacher2', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.VIEW_TEACHERS] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  otherGuardian: { userId: 'u-parent-bob', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  self: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  classmate: { userId: 'u-bob', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  adult: { userId: 'u-adult', role: 'STAFF', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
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

function build(user: Caller, consent: string | null = 'GRANTED') {
  STUDENTS[0].consent = consent;
  STUDENTS[1].consent = consent;
  STUDENTS[0].photoKey = PHOTO;
  STUDENTS[1].photoKey = 'profile-photos/students/bob/1.png';
  TEACHERS[0].photoKey = 'profile-photos/teachers/T1/1.png';
  TEACHERS[1].photoKey = null;
  const prisma = fakePrisma();
  const access = new StudentPhotoAccessService(prisma as never);
  const avatars = new AvatarService(prisma as never, config as never, access);
  jest.spyOn(avatars, 'getPhotoUrl').mockImplementation(async (key) => `photo:${key}`);
  jest.spyOn(avatars, 'getAvatarUrl').mockImplementation(async (key) => `avatar:${key}`);
  const deletePhoto = jest.spyOn(avatars, 'deletePhoto').mockResolvedValue();
  const request = { user: { permissions: [], ...user } };
  const consentService = new StudentPhotoConsentService(prisma as never, request as never);
  const students = new StudentsService(prisma as never, {} as never, request as never);
  const studentPhotos = new StudentPhotosService(prisma as never, students, avatars, access, request as never);
  const assertCanOpen = jest.fn(async () => undefined);
  const teacherPhotos = new TeacherPhotosService(prisma as never, { assertCanOpen } as never, avatars);
  return { prisma, avatars, studentPhotos, consentService, teacherPhotos, assertCanOpen, deletePhoto, user: { permissions: [], ...user } };
}

const JPG = { mimeType: 'image/jpeg', size: 200_000 };

describe('student photo — upload URL', () => {
  it.each([
    ['an admin', callers.admin],
    ['a custom role with MANAGE_PROFILE_PHOTOS', callers.staffWithPhotos],
  ])('is issued to %s, signed for the declared size and type', async (_who, caller) => {
    const { studentPhotos } = build(caller);
    const { uploadUrl, storageKey } = await studentPhotos.createUploadUrl('ana', JPG.mimeType, JPG.size);
    expect(storageKey).toMatch(/^profile-photos\/students\/ana\/\d+\.jpg$/);
    const url = new URL(uploadUrl);
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-length');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-type');
  });

  it.each([
    ['an admin of another organization', callers.otherOrgAdmin],
    ['staff without MANAGE_PROFILE_PHOTOS', callers.staff],
    ['the teacher of the student', callers.teacherOfStudent],
    ['the homeroom teacher', callers.homeroom],
    ['a guardian (they propose in S05)', callers.guardian],
    ['the student', callers.self],
  ])('is refused to %s', async (_who, caller) => {
    const { studentPhotos } = build(caller);
    await expect(studentPhotos.createUploadUrl('ana', JPG.mimeType, JPG.size)).rejects.toEqual(
      expect.objectContaining({ message: STUDENT_DENIED }),
    );
  });

  it('refuses a guardian even if their role held the permission', async () => {
    const { studentPhotos } = build({ ...callers.guardian, permissions: [Perm.MANAGE_PROFILE_PHOTOS] });
    await expect(studentPhotos.createUploadUrl('ana', JPG.mimeType, JPG.size)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([
    ['a GIF', 'image/gif', 100],
    ['a PDF', 'application/pdf', 100],
    ['no type', undefined as unknown as string, 100],
    ['more than 5 MB', 'image/png', 5 * 1024 * 1024 + 1],
    ['an empty file', 'image/png', 0],
    ['no declared size', 'image/png', undefined as unknown as number],
  ])('refuses %s with the photo message', async (_what, mimeType, size) => {
    const { studentPhotos } = build(callers.admin);
    await expect(studentPhotos.createUploadUrl('ana', mimeType, size)).rejects.toEqual(
      expect.objectContaining({ status: 400, message: PHOTO_INVALID }),
    );
  });

  it('accepts exactly 5 MB and PNG / WebP', async () => {
    const { studentPhotos } = build(callers.admin);
    await expect(studentPhotos.createUploadUrl('ana', 'image/png', 5 * 1024 * 1024)).resolves.toBeDefined();
    await expect(studentPhotos.createUploadUrl('ana', 'image/webp', 10)).resolves.toBeDefined();
  });
});

describe('student photo — set and remove', () => {
  it('stores a key under the student prefix, stamps photoUpdatedAt and deletes the previous object', async () => {
    const { studentPhotos, prisma, deletePhoto } = build(callers.admin);
    const key = 'profile-photos/students/ana/200.webp';
    await expect(studentPhotos.setPhoto('ana', key)).resolves.toMatchObject({ hasPhoto: true });
    expect(prisma.student.update).toHaveBeenCalledWith({
      where: { id: 'ana' },
      data: { photoKey: key, photoUpdatedAt: expect.any(Date) },
    });
    expect(deletePhoto).toHaveBeenCalledWith(PHOTO);
  });

  it.each([
    ['another student\'s prefix', 'profile-photos/students/bob/200.jpg'],
    ['a teacher prefix', 'profile-photos/teachers/T1/200.jpg'],
    ['an avatar key', 'avatars/u-ana/200.jpg'],
    ['a nested path', 'profile-photos/students/ana/x/200.jpg'],
    ['a traversal', 'profile-photos/students/ana/../bob/200.jpg'],
    ['another extension', 'profile-photos/students/ana/200.gif'],
    ['an empty key', ''],
    ['no key', undefined as unknown as string],
  ])('refuses %s with 400', async (_what, key) => {
    const { studentPhotos, prisma } = build(callers.admin);
    await expect(studentPhotos.setPhoto('ana', key)).rejects.toMatchObject({ status: 400 });
    expect(prisma.student.update).not.toHaveBeenCalled();
  });

  it('refuses a guardian and a custom role without the permission', async () => {
    for (const caller of [callers.guardian, callers.staff, callers.otherOrgAdmin]) {
      const { studentPhotos, prisma } = build(caller);
      await expect(studentPhotos.setPhoto('ana', 'profile-photos/students/ana/200.jpg')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(studentPhotos.removePhoto('ana')).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.student.update).not.toHaveBeenCalled();
    }
  });

  it('removes the photo, stamps photoUpdatedAt and deletes the object', async () => {
    const { studentPhotos, prisma, deletePhoto } = build(callers.staffWithPhotos);
    await expect(studentPhotos.removePhoto('ana')).resolves.toMatchObject({ hasPhoto: false });
    expect(prisma.student.update).toHaveBeenCalledWith({
      where: { id: 'ana' },
      data: { photoKey: null, photoUpdatedAt: expect.any(Date) },
    });
    expect(deletePhoto).toHaveBeenCalledWith(PHOTO);
  });
});

describe('student photo — download', () => {
  it.each([
    ['admin', callers.admin],
    ['staff with MANAGE_STUDENTS', callers.staff],
    ['the teacher of the student', callers.teacherOfStudent],
    ['the homeroom teacher', callers.homeroom],
    ['the guardian', callers.guardian],
    ['the student', callers.self],
  ])('is served to %s', async (_who, caller) => {
    await expect(build(caller).studentPhotos.getPhotoUrl('ana')).resolves.toEqual({ url: `photo:${PHOTO}` });
  });

  it.each([
    ['an unrelated teacher', callers.unrelatedTeacher],
    ['a classmate', callers.classmate],
    ['another child\'s guardian', callers.otherGuardian],
    ['an admin of another organization', callers.otherOrgAdmin],
    ['a non-teaching adult without MANAGE_STUDENTS', callers.adult],
  ])('is refused to %s', async (_who, caller) => {
    await expect(build(caller).studentPhotos.getPhotoUrl('ana')).rejects.toEqual(expect.objectContaining({ message: STUDENT_DENIED }));
  });

  it('answers an empty url for a student without a photo', async () => {
    await expect(build(callers.admin).studentPhotos.getPhotoUrl('cris')).resolves.toEqual({ url: '' });
  });
});

describe('student photo — batch for lists', () => {
  it('returns only the photos the caller may see, with one relationship query', async () => {
    const { studentPhotos, prisma } = build(callers.teacherOfStudent);
    await expect(studentPhotos.getPhotoUrls(['ana', 'bob', 'cris', 'nobody'])).resolves.toEqual({ ana: `photo:${PHOTO}` });
    // One read of the students' rows, one of the enrollments, however many students are listed.
    expect(prisma.student.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.courseEnrollment.findMany).toHaveBeenCalledTimes(1);
  });

  it('gives an admin every photo of the organization and a classmate none of another student', async () => {
    expect(Object.keys(await build(callers.admin).studentPhotos.getPhotoUrls(['ana', 'bob', 'cris'])).sort()).toEqual(['ana', 'bob']);
    expect(await build(callers.classmate).studentPhotos.getPhotoUrls(['ana'])).toEqual({});
    expect(await build(callers.otherOrgAdmin).studentPhotos.getPhotoUrls(['ana', 'bob'])).toEqual({});
  });

  it('gives a guardian only their own child', async () => {
    expect(Object.keys(await build(callers.guardian).studentPhotos.getPhotoUrls(['ana', 'bob']))).toEqual(['ana']);
  });
});

describe('teacher photo — writes (BR .6, FR .8)', () => {
  const key = 'profile-photos/teachers/T1/200.png';

  it.each([
    ['the teacher themself', { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS] }],
    ['an admin', callers.admin],
    ['a holder of MANAGE_PROFILE_PHOTOS', { userId: 'u-hr', role: 'RRHH', organizationId: 'org-1', permissions: [Perm.VIEW_TEACHERS, Perm.MANAGE_PROFILE_PHOTOS] }],
  ])('lets %s upload, set and remove', async (_who, caller) => {
    const { teacherPhotos, prisma, deletePhoto } = build(caller);
    const upload = await teacherPhotos.createUploadUrl(caller as never, 'T1', 'image/png', 1000);
    expect(upload.storageKey).toMatch(/^profile-photos\/teachers\/T1\/\d+\.png$/);
    await expect(teacherPhotos.setPhoto(caller as never, 'T1', key)).resolves.toMatchObject({ hasPhoto: true });
    expect(prisma.teacher.update).toHaveBeenCalledWith({ where: { id: 'T1' }, data: { photoKey: key, photoUpdatedAt: expect.any(Date) } });
    expect(deletePhoto).toHaveBeenCalledWith('profile-photos/teachers/T1/1.png');
    await expect(teacherPhotos.removePhoto(caller as never, 'T1')).resolves.toMatchObject({ hasPhoto: false });
  });

  it.each([
    ['another teacher', callers.unrelatedTeacher],
    ['a guardian', callers.guardian],
    ['a student', callers.self],
    ['staff with MANAGE_STUDENTS only', callers.staff],
  ])('refuses %s with 403', async (_who, caller) => {
    const { teacherPhotos, prisma } = build(caller);
    const user = { ...caller, permissions: caller.permissions } as never;
    for (const call of [
      () => teacherPhotos.createUploadUrl(user, 'T1', 'image/png', 1000),
      () => teacherPhotos.setPhoto(user, 'T1', key),
      () => teacherPhotos.removePhoto(user, 'T1'),
    ]) {
      await expect(call()).rejects.toEqual(expect.objectContaining({ message: TEACHER_PHOTO_DENIED }));
    }
    expect(prisma.teacher.update).not.toHaveBeenCalled();
  });

  it('refuses an admin or holder from another organization', async () => {
    const { teacherPhotos } = build(callers.otherOrgAdmin);
    await expect(teacherPhotos.removePhoto(callers.otherOrgAdmin as never, 'T1')).rejects.toBeInstanceOf(ForbiddenException);
    const holder = { userId: 'u-hr', role: 'RRHH', organizationId: 'org-2', permissions: [Perm.MANAGE_PROFILE_PHOTOS] };
    await expect(teacherPhotos.removePhoto(holder as never, 'T1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses a key of another teacher and the photo message for a bad file', async () => {
    const caller = { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [] };
    const { teacherPhotos } = build(caller);
    await expect(teacherPhotos.setPhoto(caller as never, 'T1', 'profile-photos/teachers/T2/1.png')).rejects.toMatchObject({ status: 400 });
    await expect(teacherPhotos.createUploadUrl(caller as never, 'T1', 'image/gif', 10)).rejects.toMatchObject({ status: 400, message: PHOTO_INVALID });
  });
});

describe('teacher photo — download', () => {
  it('is gated by the same check that opens the profile', async () => {
    const { teacherPhotos, assertCanOpen } = build(callers.unrelatedTeacher);
    assertCanOpen.mockRejectedValueOnce(new ForbiddenException('No tienes acceso a este docente.'));
    await expect(teacherPhotos.getPhotoUrl(callers.guardian as never, 'T1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('serves the official photo, else the account image, else nothing', async () => {
    const { teacherPhotos } = build(callers.admin);
    await expect(teacherPhotos.getPhotoUrl(callers.admin as never, 'T1')).resolves.toEqual({ url: 'photo:profile-photos/teachers/T1/1.png' });
    await expect(teacherPhotos.getPhotoUrl(callers.admin as never, 'T2')).resolves.toEqual({ url: 'avatar:avatars/u-teacher2/1.png' });
  });
});

describe('avatar resolution (FR .9, BR .7)', () => {
  const urls = async (caller: Caller, ids: string[]) => build(caller).avatars.getAvatarUrls(caller as never, ids);

  it('shows a student user\'s official photo to the teacher of the student, a guardian and an admin', async () => {
    for (const caller of [callers.teacherOfStudent, callers.homeroom, callers.guardian, callers.admin]) {
      expect((await urls(caller, ['u-ana']))['u-ana']).toBe(`photo:${PHOTO}`);
    }
  });

  it('shows nothing (initials) to a classmate, an unrelated teacher and other adults, never the student\'s own image', async () => {
    for (const caller of [callers.classmate, callers.unrelatedTeacher, callers.adult, callers.otherGuardian]) {
      expect((await urls(caller, ['u-ana']))['u-ana']).toBeNull();
    }
  });

  it('shows nothing across organizations', async () => {
    expect(await urls(callers.otherOrgAdmin, ['u-ana'])).toEqual({});
  });

  it('serves the student themself the official photo, and their own image when there is none', async () => {
    expect((await urls(callers.self, ['u-ana']))['u-ana']).toBe(`photo:${PHOTO}`);
    const noPhoto = { ...callers.classmate };
    STUDENTS[1].photoKey = null;
    const { avatars } = build(noPhoto);
    STUDENTS[1].photoKey = null;
    expect((await avatars.getAvatarUrls(noPhoto as never, ['u-bob']))['u-bob']).toBe('avatar:avatars/u-bob/1.png');
  });

  it('shows a teacher\'s official photo over their image, and the image when there is no photo', async () => {
    const result = await urls(callers.classmate, ['u-teacher', 'u-teacher2']);
    expect(result).toEqual({
      'u-teacher': 'photo:profile-photos/teachers/T1/1.png',
      'u-teacher2': 'avatar:avatars/u-teacher2/1.png',
    });
  });

  it('keeps the same-organization rule for other adults', async () => {
    expect(await urls(callers.classmate, ['u-adult', 'u-far'])).toEqual({ 'u-adult': 'avatar:avatars/u-adult/1.png' });
  });

  it('resolves a whole list with one student lookup and one relationship check', async () => {
    const { avatars, prisma } = build(callers.teacherOfStudent);
    await avatars.getAvatarUrls(callers.teacherOfStudent as never, ['u-ana', 'u-bob', 'u-teacher', 'u-adult']);
    // Avatar lookup + relationship read of the students (2), one enrollment query for the teacher candidates.
    expect(prisma.student.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.courseEnrollment.findMany).toHaveBeenCalledTimes(1);
  });

  it('without a student-access provider only the student themself gets a photo', async () => {
    const prisma = fakePrisma();
    const avatars = new AvatarService(prisma as never, config as never);
    jest.spyOn(avatars, 'getPhotoUrl').mockImplementation(async (key) => `photo:${key}`);
    expect((await avatars.getAvatarUrls(callers.teacherOfStudent as never, ['u-ana']))['u-ana']).toBeNull();
  });
});

// PPL-001-S06: a channel or conversation viewer asks for the avatars of its members through the same
// resolution (`getAvatarUrls`, behind `/users/avatar-urls`, `/users/avatar-download-url` and
// `/users/:id/presigned-avatar-url`), so the server decides per viewer (FR .12).
describe('avatars of channel members (FR-PPL-001.12)', () => {
  const MEMBERS = ['u-ana', 'u-parent', 'u-teacher', 'u-adult', 'u-bob'];
  const batch = (caller: Caller, consent: string | null) => build(caller, consent).avatars.getAvatarUrls(caller as never, MEMBERS);
  const single = async (caller: Caller, consent: string | null) => {
    const { avatars } = build(caller, consent);
    await avatars.assertCanRead(caller as never, 'u-ana');
    return (await avatars.createAvatarDownloadUrl(caller as never, 'u-ana')).downloadUrl;
  };

  it.each([
    ['another guardian', callers.otherGuardian],
    ['a classmate', callers.classmate],
    ['an unrelated teacher', callers.unrelatedTeacher],
    ['an unrelated staff member', callers.adult],
  ])('never gives %s the student photo, whatever the consent', async (_who, caller) => {
    for (const consent of ['GRANTED', 'PENDING', 'DENIED', null]) {
      expect((await batch(caller, consent))['u-ana']).toBeNull();
      expect(await single(caller, consent)).toBe('');
    }
  });

  it('never gives a student viewer another student\'s account image either', async () => {
    const result = await batch(callers.classmate, 'GRANTED');
    expect(result['u-ana']).toBeNull();
    expect(JSON.stringify(result)).not.toContain('avatars/u-ana');
  });

  it('gives the student guardian and the teacher the photo when the consent is GRANTED', async () => {
    for (const caller of [callers.guardian, callers.teacherOfStudent, callers.homeroom, callers.admin]) {
      expect((await batch(caller, 'GRANTED'))['u-ana']).toBe(`photo:${PHOTO}`);
      expect(await single(caller, 'GRANTED')).toBe(`photo:${PHOTO}`);
    }
  });

  it.each(['PENDING', 'DENIED', null])('with consent %s only the guardian and admins get it, not the teacher', async (consent) => {
    for (const caller of [callers.guardian, callers.admin]) {
      expect((await batch(caller, consent))['u-ana']).toBe(`photo:${PHOTO}`);
    }
    for (const caller of [callers.teacherOfStudent, callers.homeroom]) {
      expect((await batch(caller, consent))['u-ana']).toBeNull();
      expect(await single(caller, consent)).toBe('');
    }
  });

  it('keeps the adults\' avatars for every member of the channel', async () => {
    for (const caller of [callers.otherGuardian, callers.classmate, callers.guardian]) {
      const result = await batch(caller, 'GRANTED');
      expect(result['u-teacher']).toBe('photo:profile-photos/teachers/T1/1.png');
      expect(result['u-adult']).toBe('avatar:avatars/u-adult/1.png');
    }
  });

  it('resolves a channel page of members with a constant number of queries', async () => {
    const { avatars, prisma } = build(callers.otherGuardian, 'GRANTED');
    await avatars.getAvatarUrls(callers.otherGuardian as never, MEMBERS);
    const small = prisma.user.findMany.mock.calls.length + prisma.student.findMany.mock.calls.length + prisma.teacher.findMany.mock.calls.length;
    await avatars.getAvatarUrls(callers.otherGuardian as never, [...MEMBERS, 'u-teacher2', 'u-far']);
    const large = prisma.user.findMany.mock.calls.length + prisma.student.findMany.mock.calls.length + prisma.teacher.findMany.mock.calls.length;
    expect(large - small).toBe(small);
  });
});

// PPL-001-S04: image consent.
describe('photo consent — recording (FR .10)', () => {
  const grant = { status: 'GRANTED' as const, grantedByParentId: 'par-u-parent' };

  it.each([
    ['an admin', callers.admin],
    ['staff with MANAGE_STUDENTS', callers.staff],
  ])('lets %s record it, with the guardian and the caller as recorder', async (_who, caller) => {
    const { consentService, prisma } = build(caller, null);
    const result = await consentService.record('ana', { ...grant, grantedAt: '2026-12-01' });
    expect(result).toEqual({ status: 'GRANTED', grantedBy: { id: 'par-u-parent', name: 'Mara Pérez' }, grantedAt: new Date('2026-12-01') });
    expect(prisma.studentPhotoConsent.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { studentId: 'ana' },
        create: { studentId: 'ana', status: 'GRANTED', grantedByParentId: 'par-u-parent', grantedAt: new Date('2026-12-01'), recordedById: caller.userId },
        update: expect.objectContaining({ recordedById: caller.userId }),
      }),
    );
  });

  it('defaults the date to now', async () => {
    const { consentService } = build(callers.admin);
    const result = await consentService.record('ana', { status: 'DENIED', grantedByParentId: 'par-u-parent' });
    expect(result.status).toBe('DENIED');
    expect(Date.now() - (result.grantedAt as Date).getTime()).toBeLessThan(5000);
  });

  it.each([
    ['another organization', callers.otherOrgAdmin],
    ['staff without MANAGE_STUDENTS', callers.adult],
    ['a guardian', callers.guardian],
    ['a guardian holding MANAGE_STUDENTS', { ...callers.guardian, permissions: [Perm.MANAGE_STUDENTS] }],
    ['the student', callers.self],
    ['a student holding MANAGE_STUDENTS', { ...callers.self, permissions: [Perm.MANAGE_STUDENTS] }],
  ])('is refused to %s', async (_who, caller) => {
    const { consentService, prisma } = build(caller);
    await expect(consentService.record('ana', grant)).rejects.toEqual(expect.objectContaining({ status: 403, message: STUDENT_DENIED }));
    expect(prisma.studentPhotoConsent.upsert).not.toHaveBeenCalled();
  });

  it.each([
    ['no guardian', { status: 'GRANTED' as const }],
    ['a guardian of another student', { status: 'DENIED' as const, grantedByParentId: 'par-u-parent-bob' }],
    ['an unknown guardian', { status: 'GRANTED' as const, grantedByParentId: 'nobody' }],
  ])('refuses GRANTED / DENIED with %s', async (_what, input) => {
    const { consentService, prisma } = build(callers.admin);
    await expect(consentService.record('ana', input)).rejects.toMatchObject({ status: 400, message: CONSENT_GUARDIAN_REQUIRED });
    expect(prisma.studentPhotoConsent.upsert).not.toHaveBeenCalled();
  });

  it('refuses a future date and an invalid date or status', async () => {
    const { consentService } = build(callers.admin);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    await expect(consentService.record('ana', { ...grant, grantedAt: tomorrow })).rejects.toMatchObject({ status: 400, message: CONSENT_DATE_FUTURE });
    await expect(consentService.record('ana', { ...grant, grantedAt: 'soon' })).rejects.toMatchObject({ status: 400 });
    await expect(consentService.record('ana', { status: 'MAYBE' as never })).rejects.toMatchObject({ status: 400 });
  });

  it('clears the guardian and the date for PENDING', async () => {
    const { consentService, prisma } = build(callers.admin);
    await expect(consentService.record('ana', { status: 'PENDING', grantedByParentId: 'par-u-parent', grantedAt: '2026-12-01' })).resolves.toEqual({
      status: 'PENDING',
      grantedBy: null,
      grantedAt: null,
    });
    expect(prisma.studentPhotoConsent.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { status: 'PENDING', grantedByParentId: null, grantedAt: null, recordedById: 'u-admin' } }),
    );
  });
});

describe('photo consent — visibility (BR .7, .8)', () => {
  const MATRIX: [string, Caller, boolean][] = [
    ['admin', callers.admin, true],
    ['holder of MANAGE_PROFILE_PHOTOS', callers.staffWithPhotos, true],
    ['guardian', callers.guardian, true],
    ['teacher of the student', callers.teacherOfStudent, false],
    ['homeroom teacher', callers.homeroom, false],
    ['staff without the permission', callers.staff, false],
    ['the student themself', callers.self, false],
    ['a classmate', callers.classmate, false],
  ];
  const photoManagerTeacher = { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.MANAGE_PROFILE_PHOTOS] };

  describe.each([['PENDING'], ['DENIED'], [null]])('with consent %s', (consent) => {
    it.each(MATRIX)('single GET for %s', async (_who, caller, sees) => {
      const result = await build(caller, consent).studentPhotos.getPhotoUrl('ana').catch(() => ({ url: '' }));
      expect(result).toEqual({ url: sees ? `photo:${PHOTO}` : '' });
    });

    it.each(MATRIX)('batch for %s', async (_who, caller, sees) => {
      expect(await build(caller, consent).studentPhotos.getPhotoUrls(['ana'])).toEqual(sees ? { ana: `photo:${PHOTO}` } : {});
    });

    it.each(MATRIX)('avatar for %s', async (_who, caller, sees) => {
      const { avatars } = build(caller, consent);
      const url = (await avatars.getAvatarUrls(caller as never, ['u-ana']))['u-ana'];
      // The student themself falls back to their own image, never to the official photo.
      expect(url).toBe(sees ? `photo:${PHOTO}` : caller.userId === 'u-ana' ? 'avatar:avatars/u-ana/1.png' : null);
    });

    it('serves a teacher who also holds MANAGE_PROFILE_PHOTOS', async () => {
      expect(await build(photoManagerTeacher, consent).studentPhotos.getPhotoUrls(['ana'])).toEqual({ ana: `photo:${PHOTO}` });
    });
  });

  it('serves a granted photo as before, and a change takes effect on the next read', async () => {
    const { studentPhotos } = build(callers.teacherOfStudent, 'GRANTED');
    expect(await studentPhotos.getPhotoUrl('ana')).toEqual({ url: `photo:${PHOTO}` });
    STUDENTS[0].consent = 'DENIED';
    expect(await studentPhotos.getPhotoUrl('ana')).toEqual({ url: '' });
    expect(await studentPhotos.getPhotoUrls(['ana'])).toEqual({});
  });

  it('still refuses other organizations and unrelated callers outright', async () => {
    expect(await build(callers.otherOrgAdmin, 'PENDING').studentPhotos.getPhotoUrls(['ana'])).toEqual({});
    expect(await build({ ...callers.unrelatedTeacher, permissions: [Perm.MANAGE_PROFILE_PHOTOS] }, 'PENDING').studentPhotos.getPhotoUrls(['ana'])).toEqual({});
  });

  it('keeps the batch at a constant number of queries', async () => {
    for (const consent of ['GRANTED', 'PENDING']) {
      const { studentPhotos, prisma } = build(callers.teacherOfStudent, consent);
      await studentPhotos.getPhotoUrls(['ana', 'bob', 'cris']);
      // The consent rides with the student rows: two student reads, at most one enrollment read.
      expect(prisma.student.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.courseEnrollment.findMany.mock.calls.length).toBeLessThanOrEqual(1);
    }
  });
});
