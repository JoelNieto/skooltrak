import { AuthUserContext, AvatarService } from '@/auth';
import { Injectable, Optional } from '@nestjs/common';
import { CourseCoverStorage } from '../courses/course-cover-storage';
import { PrismaService } from '../prisma.service';
import { StudentPhotoAccessService } from '../profile-photos/student-photo-access.service';

/**
 * COM-006 BR .1, .3: the pictures of a direct-messages response. This is the only communication file
 * allowed to read or sign a photo (`communication-photos.spec.ts` guards the rest): channels and every
 * other payload still carry names and ids only (FR-PPL-001.12).
 */

export interface PersonFace {
  imageUrl: string | null;
  /** `User.color`, an `hsl(…)` string the client maps to an avatar token (BR .8). */
  color: string | null;
}
export interface StudentFace extends PersonFace {
  /** The student's current class group. */
  group: string | null;
}
export interface SchoolCrest {
  logoUrl: string | null;
  primaryColor: string | null;
}

export interface FaceRequest {
  /** Conversation participants and message senders. Never a school-inbox handler seen by a parent (BR .2). */
  userIds?: Iterable<string>;
  studentIds?: Iterable<string>;
  /** The schools of the response; their logo keys are signed, no query. */
  schools?: { id: string; logo: string | null; primaryColor: string | null }[];
}

/** What `resolve` found; every lookup falls back to "no picture" for an id it was not asked about. */
export interface FaceBook {
  person(userId: string): PersonFace;
  student(studentId: string): StudentFace;
  school(schoolId: string): SchoolCrest;
}

const NO_PERSON: PersonFace = { imageUrl: null, color: null };
const NO_STUDENT: StudentFace = { imageUrl: null, color: null, group: null };
const NO_CREST: SchoolCrest = { logoUrl: null, primaryColor: null };

/** A resolver that found nothing, for callers without storage (unit tests, no resolver provided). */
export const EMPTY_FACES: FaceBook = { person: () => NO_PERSON, student: () => NO_STUDENT, school: () => NO_CREST };

/** A stable `hsl()` colour from an id, for a student whose user has none (BR .1). */
export function colorFromId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return `hsl(${hash % 360}, 70%, 70%)`;
}

const unique = (ids: Iterable<string> | undefined) => [...new Set([...(ids ?? [])].filter(Boolean))];

@Injectable()
export class DirectAvatarsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly avatars: AvatarService,
    private readonly access: StudentPhotoAccessService,
    // The same private bucket as the course covers; signs the school's logo key.
    @Optional() private readonly storage?: CourseCoverStorage,
  ) {}

  /**
   * One lookup per kind for the whole response, never per row (BR .3): the users' `image` and `color`,
   * the teachers' official photo, the students' photo, group and colour, and the schools' logo.
   * Photos are decided for `caller` (BR .1); a URL the caller may not see is `null`.
   */
  async resolve(caller: AuthUserContext, request: FaceRequest): Promise<FaceBook> {
    const userIds = unique(request.userIds);
    const studentIds = unique(request.studentIds);
    const [users, teachers, students, visible] = await Promise.all([
      userIds.length
        ? this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, image: true, color: true } })
        : Promise.resolve([] as never[]),
      userIds.length
        ? this.prisma.teacher.findMany({ where: { userId: { in: userIds } }, select: { userId: true, photoKey: true } })
        : Promise.resolve([] as never[]),
      studentIds.length
        ? this.prisma.student.findMany({
            where: { id: { in: studentIds } },
            select: { id: true, photoKey: true, classGroup: { select: { name: true } }, user: { select: { color: true } } },
          })
        : Promise.resolve([] as never[]),
      // Guardians and admins always, teachers and staff only with consent (BR .1, PPL-001 BR .7, .8).
      studentIds.length ? this.access.visiblePhotoStudentIds(caller, studentIds) : new Set<string>(),
    ]);

    const teacherKey = new Map<string, string | null>(teachers.map((t) => [t.userId as string, t.photoKey] as const));
    const persons = new Map<string, PersonFace>();
    await Promise.all(
      users.map(async (u) => {
        // A teacher's official photo (the other participant may see it, BR-PPL-001.3), else their own image.
        const key = teacherKey.get(u.id);
        const official = key ? await this.avatars.getPhotoUrl(key) : null;
        persons.set(u.id, { imageUrl: official ?? (await this.userImage(u.image)), color: u.color ?? null });
      }),
    );

    const faces = new Map<string, StudentFace>();
    await Promise.all(
      students.map(async (s) => {
        const url = s.photoKey && visible.has(s.id) ? await this.avatars.getPhotoUrl(s.photoKey) : null;
        faces.set(s.id, { imageUrl: url, color: s.user?.color ?? colorFromId(s.id), group: s.classGroup?.name ?? null });
      }),
    );

    const crests = new Map<string, SchoolCrest>();
    await Promise.all(
      (request.schools ?? []).map(async (s) => {
        const logoUrl = s.logo && this.storage ? await this.storage.url(s.logo).catch(() => null) : null;
        crests.set(s.id, { logoUrl, primaryColor: s.primaryColor ?? null });
      }),
    );

    return {
      person: (id) => persons.get(id) ?? NO_PERSON,
      student: (id) => faces.get(id) ?? NO_STUDENT,
      school: (id) => crests.get(id) ?? NO_CREST,
    };
  }

  /** An http(s) image passes through; a stored key is signed. */
  private async userImage(value: string | null): Promise<string | null> {
    if (!value) return null;
    return /^https?:\/\//i.test(value) ? value : this.avatars.getAvatarUrl(value);
  }
}
