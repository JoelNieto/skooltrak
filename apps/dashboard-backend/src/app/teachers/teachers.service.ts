import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import type { AuthUserContext } from '@/auth';
import { OnboardingStep, Perm, sendUserInvitation } from '@/auth';
import { Prisma } from '@generated/prisma';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import { Request } from 'express';
import { normalizeOfficeHours } from '../communication/office-hours';
import { ACTIVE_ENROLLMENT, enrolledCourses } from '../courses/course-roster';
import { errorSummary } from '../error-summary';
import { requireOrganization } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { recordProfileReads } from '../profile-access/profile-access-log';
import {
  birthdayOf,
  isFamilyRole,
  isTheTeacher,
  matchTeacherRow,
  parseTeacherPrivate,
  sendsTeacherOnlyField,
  splitTeacherData,
  TEACHER_LOCKED_FIELD,
  TEACHER_ME_FIELDS,
  TEACHER_ONLY_FIELD_DENIED,
  TEACHER_PRIVATE_FIELDS,
  TEACHER_SELF_PRIVATE_FIELDS,
  TeacherPrivateValueError,
  TeacherRow,
  TeacherSections,
  teacherSectionsFor,
  writableTeacherData,
} from './teacher-profile';
import { buildCourseRows, FamilyCourseLink, roleSummary, teacherActions, teacherRoleOptions } from './teacher-profile-layout';
import {
  assertCanAssignRole,
  assertNotOwnRoleChange,
  assertSelectableTeacherRole,
  EMPLOYEE_CODE_IN_USE,
  isEmployeeCodeConflict,
  normalizeBio,
  normalizeEmployeeCode,
  normalizeTitle,
  parseTeacherSince,
  parseEducation,
  ROLE_CHANGE_DENIED,
  TeacherEducationValueError,
} from './teacher-form-rules';
import { CreateTeacherInput } from './dto/create-teacher.input';
import { UpdateTeacherInput } from './dto/update-teacher.input';
import { UpdateTeacherEducationInput } from './dto/update-teacher-education.input';
import { UpdateTeacherPrivateInput } from './dto/update-teacher-private.input';
import { listOrderBy, ListSorts } from '../list-order';
import { pickFields } from '@/auth/pick-fields';

export const EMAIL_IN_OTHER_ORGANIZATION = 'Ese correo ya pertenece a una cuenta de otra organización';
export const TEACHER_ORG_DENIED = 'El docente no pertenece a tu organización';
export const TEACHER_NO_ACCESS = 'No tienes acceso a este docente.';
export const NO_OWN_TEACHER = 'No tienes un perfil docente.';
export const TEACHER_PRIVATE_MISSING = 'Datos privados no encontrados';
export const TEACHER_NO_ACCOUNT = 'El docente no tiene una cuenta de usuario.';

/** The education rows as the profile and `PUT /teachers/:id/education` return them. */
const EDUCATION_SELECT = { id: true, degree: true, institution: true, year: true } satisfies Prisma.TeacherEducationSelect;

/**
 * The admin form's text fields as stored (BR .1, .3): bio at most 280, title from the list, employee code
 * trimmed (empty clears it), blank middle and mother names as none. Only the keys present change.
 */
function normalizeFormFields(data: Record<string, unknown>): void {
  if ('bio' in data) data['bio'] = normalizeBio(data['bio'] as string | null);
  if ('title' in data) data['title'] = normalizeTitle(data['title'] as string | null);
  if ('employeeCode' in data) data['employeeCode'] = normalizeEmployeeCode(data['employeeCode'] as string | null);
  for (const key of ['middleName', 'motherName']) {
    if (key in data) data[key] = typeof data[key] === 'string' ? ((data[key] as string).trim() || null) : null;
  }
}

/** The ids of a teacher's courses, subjects and groups that a family member is linked to (BR .3). */
interface FamilyLinks {
  courseIds: string[];
  subjectIds: string[];
  groupIds: string[];
  /** Each child of the caller in one of the teacher's courses: the rows of *Con tu familia*. */
  childCourses: FamilyCourseLink[];
}

/** The caller's row for a teacher and the sections it allows. */
export interface TeacherAccess {
  row: TeacherRow;
  sections: TeacherSections;
  organizationId: string;
  /** The caller's user is the teacher's user (an admin who is the teacher matches row `admin` but is still the teacher). */
  isTeacher: boolean;
}

/** The private record as the profile and the private endpoints return it. */
const PRIVATE_SELECT = {
  documentId: true,
  birthDate: true,
  address: true,
  phoneNumber: true,
  personalEmail: true,
  shareBirthday: true,
} satisfies Prisma.TeacherPrivateSelect;
const PRIVATE_SELECT_WITH_ID = { teacherId: true, ...PRIVATE_SELECT } satisfies Prisma.TeacherPrivateSelect;

/** The columns the list sorts by (the table's uiSortHeader keys). */
const TEACHER_SORTS = {
  name: (d) => [{ firstName: d }, { fatherName: d }],
  createdAt: (d) => ({ createdAt: d }),
  updatedAt: (d) => ({ updatedAt: d }),
} satisfies ListSorts<Prisma.TeacherOrderByWithRelationInput>;

/** The `code` tells the form which field to mark, whatever language the message is in. */
const employeeCodeInUse = () =>
  new ConflictException({ statusCode: 409, error: 'Conflict', message: EMPLOYEE_CODE_IN_USE, code: 'EMPLOYEE_CODE_IN_USE' });

/** The `Teacher` columns an update may set; the private record's are `TEACHER_PRIVATE_FIELDS`. */
const TEACHER_FIELDS = [
  'firstName',
  'middleName',
  'fatherName',
  'motherName',
  'gender',
  'title',
  'employeeCode',
  'bio',
  'teacherSince',
  'hiredAt',
  'officeHours',
  'acceptsParentMessages',
];
/** The private details the admin form sends on create. */
const CREATE_PRIVATE_FIELDS = ['documentId', 'birthDate', 'address', 'phoneNumber', 'personalEmail'] as const;

@Injectable({ scope: Scope.REQUEST })
export class TeachersService {
  private readonly logger = new Logger(TeachersService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
  ) {
    //this.initColors();
  }
  async create(createTeacherInput: CreateTeacherInput) {
    // A new teacher always starts with `shareBirthday` off; only the teacher turns it on (BR .6).
    if ('shareBirthday' in createTeacherInput) throw new BadRequestException('shareBirthday no se acepta al crear un docente');
    const { email, roleId } = createTeacherInput;
    // `organizationId` is the session's (the controller sets it).
    const rest = pickFields(
      createTeacherInput,
      ['firstName', 'middleName', 'fatherName', 'motherName', 'organizationId', 'title', 'employeeCode', 'bio', 'teacherSince', 'hiredAt', 'gender', ...CREATE_PRIVATE_FIELDS],
      ['hiredAt', 'birthDate'],
    );
    normalizeFormFields(rest);
    // The seeded TEACHER role unless the admin picked another selectable one (BR .4); nothing is created before it's valid.
    const role = roleId
      ? await this.selectableRole(roleId, createTeacherInput.organizationId)
      : await this.prisma.role.findFirstOrThrow({
          where: { organizationId: null, name: 'TEACHER' },
          select: { id: true, name: true, organizationId: true, permissions: { select: { descriptiveId: true } } },
        });
    // No escalation: the caller holds every permission of the role, before the account is created.
    assertCanAssignRole(role, this.request.user);
    if (rest.employeeCode) await this.assertCodeFree(createTeacherInput.organizationId, rest.employeeCode);

    // Get organization name for the welcome email
    const organization = await this.prisma.organization.findUnique({
      where: { id: createTeacherInput.organizationId },
      select: { name: true },
    });

    // Random, high-entropy placeholder secret. Never derived from the document
    // ID (low-entropy, often known). Usable only after the user sets their own
    // password via the invitation reset link.
    const hashedPassword = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: { teacher: true },
    });

    if (existingUser?.teacher) {
      throw new ConflictException('Teacher already exists, contact support');
    }
    // An account of another organization is never taken over (its role, organization and password
    // would all change).
    if (existingUser?.organizationId && existingUser.organizationId !== createTeacherInput.organizationId) {
      throw new ConflictException(EMAIL_IN_OTHER_ORGANIZATION);
    }

    let userId: string;
    if (existingUser) {
      await this.prisma.user.update({
        where: { id: existingUser.id },
        data: {
          firstName: rest.firstName,
          lastName: rest.fatherName,
          organizationId: createTeacherInput.organizationId,
          roleId: role.id,
          password: hashedPassword,
          onboardingStep: OnboardingStep.COMPLETED, // Admin-created teachers skip onboarding
        },
      });
      userId = existingUser.id;

      const credentialAccount = await this.prisma.account.findFirst({
        where: { userId: existingUser.id, providerId: 'credential' },
      });
      if (credentialAccount) {
        await this.prisma.account.update({
          where: { id: credentialAccount.id },
          data: { password: hashedPassword },
        });
      } else {
        await this.prisma.account.create({
          data: {
            id: randomUUID(),
            accountId: userId,
            providerId: 'credential',
            userId,
            password: hashedPassword,
          },
        });
      }
    } else {
      const user = await this.prisma.user.create({
        data: {
          firstName: rest.firstName,
          lastName: rest.fatherName,
          email: email,
          color: this.getRandomPastelColor(),
          password: hashedPassword,
          organizationId: createTeacherInput.organizationId,
          roleId: role.id,
          emailVerified: false, // Will be verified when user clicks the email link
          onboardingStep: OnboardingStep.COMPLETED, // Admin-created teachers skip onboarding
        },
      });
      userId = user.id;

      await this.prisma.account.create({
        data: {
          id: randomUUID(),
          accountId: user.id,
          providerId: 'credential',
          userId: user.id,
          password: hashedPassword,
        },
      });
    }

    // The personal details go to the teacher's private record, created in the same write (PPL-003 BR .5).
    const { documentId, birthDate, address, phoneNumber, personalEmail, ...teacherData } = rest;
    let teacher;
    try {
      teacher = await this.prisma.teacher.create({
        data: {
          ...teacherData,
          userId,
          private: { create: { documentId, birthDate, address, phoneNumber, personalEmail } },
        },
      });
    } catch (error) {
      if (isEmployeeCodeConflict(error, !!rest.employeeCode)) throw employeeCodeInUse();
      throw error;
    }

    // Send welcome invitation email
    try {
      await sendUserInvitation({
        prisma: this.prisma,
        email,
        name: `${rest.firstName} ${rest.fatherName}`,
        role: 'teacher',
        organizationName: organization?.name || 'Skooltrak',
      });
      await this.prisma.invitationStatus.upsert({
        where: { userId },
        create: { userId, status: 'SENT' },
        update: { status: 'SENT' },
      });
      await this.prisma.onboardingAuditLog.create({
        data: {
          action: 'INVITATION_CREATED',
          userId,
          organizationId: createTeacherInput.organizationId,
          detail: `email=${email}`,
        },
      });
      this.logger.log(`Welcome invitation sent to teacher ${teacher.id}`);
    } catch (error) {
      // Record the failure so admins can see + retry; don't fail the creation.
      await this.prisma.invitationStatus.upsert({
        where: { userId },
        create: { userId, status: 'FAILED', detail: (error as Error).message },
        update: { status: 'FAILED', detail: (error as Error).message },
      });
      await this.prisma.onboardingAuditLog.create({
        data: {
          action: 'INVITATION_EMAIL_FAILED',
          userId,
          organizationId: createTeacherInput.organizationId,
          detail: `create: ${(error as Error).message}`,
        },
      });
      this.logger.error(`Failed to send welcome invitation to teacher ${teacher.id}: ${errorSummary(error)}`);
    }

    return teacher;
  }

  async initColors() {
    const users = await this.prisma.user.findMany();
    const update = users.map((user) => {
      return this.prisma.user.update({
        where: { id: user.id },
        data: { color: this.getRandomPastelColor() },
      });
    });

    await Promise.all(update);
  }

  getRandomPastelColor() {
    const hue = Math.floor(Math.random() * 360);
    return `hsl(${hue}, 70%, 70%)`;
  }

  /** The role of this id when a teacher of the organization may have it (BR .4); otherwise 400. */
  private async selectableRole(roleId: string, organizationId: string) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId }, select: { id: true, name: true, organizationId: true, permissions: { select: { descriptiveId: true } } } });
    assertSelectableTeacherRole(role, organizationId);
    return role!;
  }

  /** Throws 409 when another teacher of the organization has the code (BR .3); the unique index decides races. */
  private async assertCodeFree(organizationId: string, employeeCode: string, exceptId?: string): Promise<void> {
    const taken = await this.prisma.teacher.findFirst({
      where: { organizationId, employeeCode, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (taken) throw employeeCodeInUse();
  }

  /**
   * `GET /teachers/roles`: what the form's *Rol* select offers: the seeded `TEACHER` role and the caller's
   * organization's custom roles, each with the permissions it adds over `TEACHER` (BR .4) and whether the caller may assign it.
   */
  async findRoleOptions(organizationId: string) {
    const roles = await this.prisma.role.findMany({
      where: { OR: [{ organizationId: null, name: 'TEACHER' }, { organizationId }] },
      select: { id: true, name: true, description: true, organizationId: true, permissions: { select: { descriptiveId: true } } },
    });
    return teacherRoleOptions(roles, organizationId, this.request.user);
  }

  /**
   * The list scope of a family caller (parent or student): only the teachers of their children (or of
   * themselves) by the relationship of BR .3. `null` for everyone else, who sees the organization.
   */
  private familyScope(user: AuthUserContext | undefined): Prisma.TeacherWhereInput | null {
    if (!user || !isFamilyRole(user)) return null;
    const student: Prisma.StudentWhereInput = {
      organizationId: user.organizationId ?? undefined,
      OR: [{ userId: user.userId }, { parents: { some: { userId: user.userId } } }],
    };
    return { OR: [{ courses: { some: enrolledCourses(student) } }, { classGroups: { some: { students: { some: student } } } }] };
  }

  /** What a family member reads of a teacher in a list: names, title, bio and the display fields of the account; no email. */
  private static readonly FAMILY_LIST_SELECT = {
    id: true,
    firstName: true,
    middleName: true,
    fatherName: true,
    motherName: true,
    gender: true,
    organizationId: true,
    userId: true,
    title: true,
    bio: true,
    teacherSince: true,
    officeHours: true,
    acceptsParentMessages: true,
    createdAt: true,
    updatedAt: true,
    user: { select: { id: true, name: true, image: true, color: true } },
  } satisfies Prisma.TeacherSelect;

  /**
   * The columns of a list row. Typed as the staff shape (`include: { user }`) because the callers only
   * read the fields both shapes share; the family select is a strict subset.
   */
  private listShape(family: Prisma.TeacherWhereInput | null) {
    return (family ? { select: TeachersService.FAMILY_LIST_SELECT } : { include: { user: true } }) as { include: { user: true } };
  }

  async findAll(fetchDataInput: FetchDataQueryDto) {
    const { skip, pageSize, page, search, orderBy, orderDirection } = fetchDataInput;
    const req = this.request;
    const { organizationId } = req.user as any;
    const family = this.familyScope(req.user as AuthUserContext);

    const orConditions: Prisma.TeacherWhereInput[] = [
      { firstName: { contains: search, mode: 'insensitive' } },
      { fatherName: { contains: search, mode: 'insensitive' } },
      // Family members don't see work emails, so they can't search by them either.
      ...(family ? [] : [{ user: { email: { contains: search, mode: 'insensitive' } } } as Prisma.TeacherWhereInput]),
    ];
    const where: Prisma.TeacherWhereInput = { organizationId, OR: orConditions, ...(family ? { AND: [family] } : {}) };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.teacher.findMany({
        where,
        ...this.listShape(family),
        skip,
        take: pageSize,
        orderBy: listOrderBy<Prisma.TeacherOrderByWithRelationInput>({ orderBy, orderDirection }, TEACHER_SORTS, {
          orderBy: 'name',
          orderDirection: 'asc',
        }),
      }),
      this.prisma.teacher.count({ where }),
    ]);
    return new PaginatedResponseDto(data, total, page, pageSize);
  }

  findManyByOrganizationId(organizationId: string) {
    const family = this.familyScope(this.request.user as AuthUserContext);
    return this.prisma.teacher.findMany({
      where: { organizationId, ...(family ? { AND: [family] } : {}) },
      ...this.listShape(family),
    });
  }

  /**
   * Who the caller is to this teacher, per the matrix of PPL-001 §2 (first row that matches): admin
   * of the organization, the teacher, a family member (parent or student) or a colleague. Another
   * organization is refused; a family member needs the relationship of BR .3.
   */
  private async resolveAccess(user: AuthUserContext | undefined, id: string) {
    if (!user?.userId) throw new ForbiddenException(TEACHER_ORG_DENIED);
    const teacher = await this.prisma.teacher.findUnique({ where: { id }, select: { organizationId: true, userId: true } });
    if (!teacher) throw new NotFoundException('Docente no encontrado');
    const row = matchTeacherRow(user, teacher);
    if (!row) throw new ForbiddenException(TEACHER_ORG_DENIED);
    if (row === 'colleague' && !user.permissions?.includes(Perm.VIEW_TEACHERS)) {
      throw new ForbiddenException(TEACHER_NO_ACCESS);
    }
    const access: TeacherAccess = {
      row,
      sections: teacherSectionsFor(row, user.permissions),
      organizationId: teacher.organizationId,
      isTeacher: isTheTeacher(user, teacher),
    };
    return access;
  }

  /**
   * The teacher's courses, subjects and groups the family may see: those of a student linked to the
   * caller (guardian) or the caller themself (student) — BR .3. Empty ids mean no relationship.
   */
  private async familyLinks(userId: string, teacherId: string, organizationId: string): Promise<FamilyLinks> {
    const students = await this.prisma.student.findMany({
      where: { organizationId, OR: [{ userId }, { parents: { some: { userId } } }] },
      select: {
        firstName: true,
        classGroupId: true,
        classGroup: { select: { name: true, teacherId: true } },
        courseEnrollments: {
          where: { ...ACTIVE_ENROLLMENT, course: { teacherId } },
          select: { course: { select: { id: true, subjectId: true } } },
        },
      },
    });
    const courses = students.flatMap((student) => student.courseEnrollments.map((e) => e.course));
    const childCourses = students.flatMap((student) =>
      student.courseEnrollments.map((e) => ({
        courseId: e.course.id,
        childName: student.firstName,
        groupId: student.classGroupId,
        groupName: student.classGroup?.name ?? null,
      })),
    );
    return {
      childCourses,
      courseIds: [...new Set(courses.map((c) => c.id))],
      subjectIds: [...new Set(courses.map((c) => c.subjectId))],
      groupIds: students.filter((s) => s.classGroupId && s.classGroup?.teacherId === teacherId).map((s) => s.classGroupId as string),
    };
  }

  /**
   * `GET /teachers/:id/summary` (PPL-003-S05): who may read the load stats and for which organization. Decided by
   * the `stats` section, so it can't drift from the profile's flag: admins, `MANAGE_TEACHERS` holders and the
   * teacher themself; colleagues and family get 403, another organization 403 (404 when the teacher is missing).
   */
  async summaryTarget(user: AuthUserContext | undefined, id: string) {
    const { sections, organizationId } = await this.resolveAccess(user, id);
    if (!sections.stats) throw new ForbiddenException(TEACHER_NO_ACCESS);
    return { teacherId: id, organizationId };
  }

  /** `GET /teachers/me/summary`: the caller's own teacher record, whatever their role. 404 without one. */
  async summaryTargetOwn(user: AuthUserContext | undefined) {
    const organizationId = requireOrganization(user);
    const teacher = await this.prisma.teacher.findFirst({ where: { userId: user!.userId, organizationId }, select: { id: true } });
    if (!teacher) throw new NotFoundException(NO_OWN_TEACHER);
    return { teacherId: teacher.id, organizationId };
  }

  /**
   * Throws 403 unless the caller may open this teacher's profile (matrix row plus, for a family
   * member, the relationship of BR .3). Returns the row and, for family, the links.
   */
  async assertCanOpen(user: AuthUserContext | undefined, id: string) {
    const access = await this.resolveAccess(user, id);
    let family: FamilyLinks | null = null;
    if (access.row === 'family') {
      family = await this.familyLinks(user!.userId, id, access.organizationId);
      if (!family.courseIds.length && !family.groupIds.length) throw new ForbiddenException(TEACHER_NO_ACCESS);
    }
    return { access, family };
  }

  /**
   * The teacher profile: only the sections the caller's row allows (PPL-001 BR .1). Hidden columns
   * are never selected, and hidden sections are absent from the result, not empty. Family members see
   * only the courses, subjects and groups of their own children.
   */
  async findProfile(user: AuthUserContext | undefined, id: string) {
    const { access, family } = await this.assertCanOpen(user, id);
    return this.buildProfile(user, id, access, family);
  }

  /**
   * `GET /teachers/me` (PPL-003-S04): the caller's own profile, as `findProfile` returns it for the `self` row, with
   * `id` first so the callers that only read the id keep working. Whoever the caller's role is, they are the teacher
   * here: `sections.edit` is `self` (the form edits the BR .2 fields only), even for an admin or a `MANAGE_TEACHERS`
   * holder who is also a teacher. `404` when the caller has no teacher record in their organization.
   *
   * With `preview: 'family'` it returns what the `family` row returns for this teacher: the same code path with the
   * row forced, so it can't drift from the real family view. A preview has no guardian, so it carries no courses,
   * subjects or groups and says so in `coursesSample`. It is not a sensitive read and is never logged.
   */
  async findOwn(user: AuthUserContext | undefined, preview?: 'family') {
    const organizationId = requireOrganization(user);
    const teacher = await this.prisma.teacher.findFirst({ where: { userId: user!.userId, organizationId }, select: { id: true, organizationId: true } });
    if (!teacher) throw new NotFoundException(NO_OWN_TEACHER);
    if (preview === 'family') {
      // No permissions: the family row's `edit` must not follow the teacher's own MANAGE_TEACHERS.
      const access: TeacherAccess = { row: 'family', sections: teacherSectionsFor('family', []), organizationId, isTeacher: true };
      const none: FamilyLinks = { courseIds: [], subjectIds: [], groupIds: [], childCourses: [] };
      return { ...(await this.buildProfile(user, teacher.id, access, none, { preview: true })), coursesSample: true };
    }
    const access: TeacherAccess = {
      row: 'self',
      sections: { ...teacherSectionsFor('self', user?.permissions), edit: 'self' },
      organizationId,
      isTeacher: true,
    };
    return this.buildProfile(user, teacher.id, access, null);
  }

  /** The profile of a teacher for a caller whose row and sections are already decided. */
  private async buildProfile(
    user: AuthUserContext | undefined,
    id: string,
    access: TeacherAccess,
    family: FamilyLinks | null,
    options: { preview?: boolean } = {},
  ) {
    const { row, organizationId } = access;
    // A colleague without private access gets the birthday's day and month only if the teacher shares it:
    // the one read of the private record a profile makes outside `sections.private === 'full'` (FR .6).
    const shared =
      row === 'colleague' && access.sections.private === 'none'
        ? await this.prisma.teacherPrivate.findFirst({ where: { teacherId: id, shareBirthday: true }, select: { birthDate: true } })
        : null;
    const sections = shared ? teacherSectionsFor(row, user?.permissions, true) : access.sections;
    const select = {
      id: true,
      firstName: true,
      middleName: true,
      fatherName: true,
      motherName: true,
      gender: true,
      organizationId: true,
      userId: true,
      title: true,
      bio: true,
      teacherSince: true,
      hiredAt: true,
      // FR .7: the employee code is for admins, the teacher and colleagues; family never gets it.
      ...(row === 'family' ? {} : { employeeCode: true }),
      // FR .4: families read the education too.
      education: { orderBy: { position: 'asc' as const }, select: EDUCATION_SELECT },
      officeHours: true,
      acceptsParentMessages: true,
      photoKey: true,
      photoUpdatedAt: true,
      createdAt: true,
      updatedAt: true,
      ...(sections.private === 'full' ? { private: { select: PRIVATE_SELECT } } : {}),
      // Display fields only; the institutional email rides along with the workEmail section.
      user: {
        select: {
          id: true,
          name: true,
          image: true,
          color: true,
          ...(sections.workEmail ? { email: true, emailVerified: true } : {}),
          // The form preselects the role of whoever may change it (BR .4).
          ...(sections.edit === 'full' ? { roleId: true } : {}),
          // The role summary is the admin row's alone (FR .7).
          ...(row === 'admin' ? { role: { select: { name: true, organizationId: true, permissions: { select: { descriptiveId: true } } } } } : {}),
        },
      },
      classGroups: {
        ...(family ? { where: { id: { in: family.groupIds } } } : {}),
        select: { id: true, name: true, _count: { select: { students: true } } },
      },
      // One query for the course rows: the roster (staff only) and the class days ride along.
      courses: {
        ...(family ? { where: { id: { in: family.courseIds } } } : {}),
        select: {
          id: true,
          name: true,
          shortName: true,
          subject: { select: { name: true } },
          weeklySchedules: { where: { recess: false }, select: { classGroupId: true, weekday: true } },
          ...(family
            ? {}
            : {
                enrollments: {
                  where: ACTIVE_ENROLLMENT,
                  select: { student: { select: { classGroupId: true, classGroup: { select: { name: true } } } } },
                },
              }),
        },
      },
      // The preview has no guardian to link subjects to, so it stands in with all of them (PPL-003-S05); the real family view keeps the children-only rule.
      subjects: family && !options.preview ? { where: { id: { in: family.subjectIds } } } : true,
    } satisfies Prisma.TeacherSelect;

    const teacher = await this.prisma.teacher.findUnique({ where: { id }, select });
    if (!teacher) throw new NotFoundException('Docente no encontrado');

    // Private details read by anyone but the teacher: one log row (FR .6).
    // A family preview shows no private data, so there is nothing to log.
    if (!options.preview) {
      await recordProfileReads(this.prisma, this.logger, {
        organizationId,
        subjectType: 'TEACHER',
        subjectId: id,
        actorId: user!.userId,
        sections: sections.private === 'full' && row !== 'self' ? ['private'] : [],
      });
    }
    const { courses, classGroups, user: account, ...rest } = teacher;
    const { role, ...userFields } = (account ?? {}) as NonNullable<typeof account> & { role?: Parameters<typeof roleSummary>[0] };
    return {
      ...rest,
      user: account ? userFields : account,
      courses: courses.map(({ id: courseId, name, shortName }) => ({ id: courseId, name, shortName })),
      courseRows: buildCourseRows(courses as never, family?.childCourses ?? null),
      // A family caller sees no class sizes (BR .3).
      classGroups: classGroups.map(({ _count, ...group }) => ({ ...group, studentCount: family ? null : _count.students })),
      /** Who the caller is to this teacher (the page's breadcrumb and photo caption); it derives no role itself. */
      viewer: row,
      actions: teacherActions({
        teacherId: id,
        row,
        sections,
        user,
        acceptsParentMessages: teacher.acceptsParentMessages,
        isTeacher: access.isTeacher && !options.preview,
        previewAsFamily: options.preview,
      }),
      ...(row === 'admin' ? { roleSummary: roleSummary(role) } : {}),
      ...(sections.birthday === 'dayMonth' && shared ? { birthday: birthdayOf(shared.birthDate) } : {}),
      sections,
    };
  }

  /** `GET /teachers/:id/private`: the whole private record, for admins, the teacher and `VIEW_STAFF_PRIVATE` holders. */
  async findPrivate(user: AuthUserContext | undefined, id: string) {
    const { row, sections, organizationId } = await this.resolveAccess(user, id);
    if (sections.private !== 'full') throw new ForbiddenException(TEACHER_NO_ACCESS);
    const record = await this.prisma.teacherPrivate.findUnique({ where: { teacherId: id }, select: PRIVATE_SELECT_WITH_ID });
    if (!record) throw new NotFoundException(TEACHER_PRIVATE_MISSING);
    await recordProfileReads(this.prisma, this.logger, {
      organizationId,
      subjectType: 'TEACHER',
      subjectId: id,
      actorId: user!.userId,
      sections: row !== 'self' ? ['private'] : [],
    });
    return record;
  }

  /**
   * `PUT /teachers/:id/private`: only the fields sent change. Admins and `MANAGE_TEACHERS` holders who can read
   * the record change any; the teacher only `TEACHER_SELF_PRIVATE_FIELDS`, and any other field in the body is
   * refused with 403 (BR .2). A reader without write access (`VIEW_STAFF_PRIVATE` alone) gets 403. `shareBirthday` is
   * the teacher's alone (BR .6): anyone else who sends it gets 403 and nothing is written.
   */
  async updatePrivate(user: AuthUserContext | undefined, id: string, body: UpdateTeacherPrivateInput) {
    const { sections, isTeacher } = await this.resolveAccess(user, id);
    const sent = Object.fromEntries(Object.entries(body ?? {}).filter(([, value]) => value !== undefined));
    // The birthday switch is the teacher's choice alone (BR .6), whatever the caller's row or permissions.
    if (!isTeacher && sendsTeacherOnlyField(sent)) throw new ForbiddenException(TEACHER_ONLY_FIELD_DENIED);
    if (sections.private !== 'full' || sections.edit === 'none') throw new ForbiddenException(TEACHER_NO_ACCESS);
    if (sections.edit === 'self') {
      const locked = Object.keys(sent).some((key) => !(TEACHER_SELF_PRIVATE_FIELDS as readonly string[]).includes(key));
      if (locked) throw new ForbiddenException(TEACHER_LOCKED_FIELD);
    }
    const known = Object.fromEntries(Object.entries(sent).filter(([key]) => (TEACHER_PRIVATE_FIELDS as readonly string[]).includes(key)));
    let data: Record<string, unknown>;
    try {
      data = parseTeacherPrivate(known);
    } catch (error) {
      if (error instanceof TeacherPrivateValueError) throw new BadRequestException(error.message);
      throw error;
    }
    try {
      return await this.prisma.teacherPrivate.update({ where: { teacherId: id }, data, select: PRIVATE_SELECT_WITH_ID });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2025') throw new NotFoundException(TEACHER_PRIVATE_MISSING);
      throw error;
    }
  }

  findCount(fetchDataInput: FetchDataQueryDto) {
    const { search } = fetchDataInput;
    const req = this.request;
    const { organizationId } = req.user as any;
    const family = this.familyScope(req.user as AuthUserContext);
    return this.prisma.teacher.count({
      where: {
        organizationId,
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { fatherName: { contains: search, mode: 'insensitive' } },
          ...(family ? [] : [{ user: { email: { contains: search, mode: 'insensitive' } } } as Prisma.TeacherWhereInput]),
        ],
        ...(family ? { AND: [family] } : {}),
      },
    });
  }

  async update(id: string, updateTeacherInput: UpdateTeacherInput, user: AuthUserContext | undefined) {
    // Extract email, the role and the other non-Teacher fields. The education list has its own endpoint.
    const { email, organizationId, roleId, education: _education, ...teacherData } = updateTeacherInput as any;

    // What the caller may write follows their row (PPL-001 §2): the teacher alone edits only their own
    // fields, private details are never written by a caller who can't read them (their form didn't
    // receive them), and everything else is dropped rather than refused.
    const teacherFacts = await this.prisma.teacher.findUnique({ where: { id }, select: { organizationId: true, userId: true, user: { select: { roleId: true } } } });
    const row = user && teacherFacts ? matchTeacherRow(user, teacherFacts) : null;
    if (!row) throw new ForbiddenException(TEACHER_ORG_DENIED);
    // The birthday switch is the teacher's choice alone (BR .6), whatever the caller's row or permissions.
    if (!isTheTeacher(user, teacherFacts!) && sendsTeacherOnlyField(teacherData)) throw new ForbiddenException(TEACHER_ONLY_FIELD_DENIED);
    const sections = teacherSectionsFor(row, user?.permissions);
    if (sections.edit === 'none') throw new ForbiddenException(TEACHER_NO_ACCESS);
    // Only admins and MANAGE_TEACHERS holders change the role; the teacher editing themself is refused, not ignored (BR .4).
    if (roleId !== undefined) {
      if (sections.edit !== 'full') throw new ForbiddenException(ROLE_CHANGE_DENIED);
      if (!teacherFacts!.userId) throw new BadRequestException(TEACHER_NO_ACCOUNT);
      // Nobody changes their own role; the same role sent again is no change.
      const currentRoleId = teacherFacts!.user?.roleId;
      assertNotOwnRoleChange(user?.userId, teacherFacts!.userId, roleId, currentRoleId);
      if (roleId !== currentRoleId) {
        const role = await this.selectableRole(roleId, teacherFacts!.organizationId);
        assertCanAssignRole(role, user);
      }
    }
    const split = splitTeacherData(writableTeacherData(teacherData, sections));
    const data: Record<string, unknown> = pickFields(split.teacher, TEACHER_FIELDS, ['hiredAt']);
    const privateData: Record<string, unknown> = pickFields(split.private, TEACHER_PRIVATE_FIELDS, ['birthDate']);
    normalizeFormFields(data);
    if (typeof data['employeeCode'] === 'string') await this.assertCodeFree(teacherFacts!.organizationId, data['employeeCode'], id);
    if ('shareBirthday' in privateData && typeof privateData['shareBirthday'] !== 'boolean') {
      throw new BadRequestException('shareBirthday debe ser verdadero o falso');
    }
    if ('acceptsParentMessages' in data && typeof data['acceptsParentMessages'] !== 'boolean') {
      throw new BadRequestException('acceptsParentMessages debe ser verdadero o falso');
    }
    if ('officeHours' in data) data['officeHours'] = normalizeOfficeHours(data['officeHours'] as string | null);

    // Update teacher data (excluding email which belongs to User)
    // Phone, personal email and address are written to the private record (PPL-003 BR .5).
    let teacher;
    try {
      teacher = await this.prisma.teacher.update({
        where: { id },
        data: { ...data, ...(Object.keys(privateData).length ? { private: { update: privateData } } : {}) },
        include: { user: { select: { id: true, email: true } } },
      });
    } catch (error) {
      if (isEmployeeCodeConflict(error, typeof data['employeeCode'] === 'string')) throw employeeCodeInUse();
      throw error;
    }
    if (roleId !== undefined && roleId !== teacherFacts!.user?.roleId) await this.prisma.user.update({ where: { id: teacherFacts!.userId! }, data: { roleId } });

    // If email was provided and changed, update the user's email
    if (sections.edit === 'full' && email && teacher.user && email !== teacher.user.email) {
      // teacher.user.id is guaranteed by the include above; guard to satisfy TS when it may be null
      const userId = teacher.user.id;
      if (userId) {
        await this.prisma.user.update({
          where: { id: userId },
          data: { email },
        });
      }
    }

    return teacher;
  }

  /**
   * `PATCH /teachers/me` (PPL-003-S04, BR .2): the teacher's own public fields. Only `TEACHER_ME_FIELDS` may be in the
   * body; any other key, even with the value it already has, is refused with 403 and nothing is written. The values are
   * checked like the admin form's (bio 280, office hours 120, the title list). Whoever the caller's role is, this is the
   * teacher's own record and the whitelist applies. `404` when the caller has no teacher record.
   */
  async updateOwn(user: AuthUserContext | undefined, body: Record<string, unknown> | null | undefined) {
    const organizationId = requireOrganization(user);
    const sent = Object.fromEntries(Object.entries(body ?? {}).filter(([, value]) => value !== undefined));
    const teacher = await this.prisma.teacher.findFirst({ where: { userId: user!.userId, organizationId }, select: { id: true } });
    if (!teacher) throw new NotFoundException(NO_OWN_TEACHER);
    if (Object.keys(sent).some((key) => !(TEACHER_ME_FIELDS as readonly string[]).includes(key))) throw new ForbiddenException(TEACHER_LOCKED_FIELD);
    const data: Record<string, unknown> = { ...sent };
    normalizeFormFields(data);
    if ('teacherSince' in data) data['teacherSince'] = parseTeacherSince(data['teacherSince']);
    if ('acceptsParentMessages' in data && typeof data['acceptsParentMessages'] !== 'boolean') {
      throw new BadRequestException('acceptsParentMessages debe ser verdadero o falso');
    }
    if ('officeHours' in data) data['officeHours'] = normalizeOfficeHours(data['officeHours'] as string | null);
    if (!Object.keys(data).length) return this.findOwn(user);
    await this.prisma.teacher.update({ where: { id: teacher.id }, data });
    return this.findOwn(user);
  }

  /**
   * `PUT /teachers/:id/education`: replaces the list in one transaction, in the order sent (FR .9). For whoever
   * edits this teacher: admins, `MANAGE_TEACHERS` holders and the teacher themself; another organization is refused.
   * The rows are checked before anything is written (`parseEducation`): a bad row is a 400 and the stored list stays.
   */
  async updateEducation(user: AuthUserContext | undefined, id: string, body: UpdateTeacherEducationInput) {
    const { sections } = await this.resolveAccess(user, id);
    if (sections.edit === 'none') throw new ForbiddenException(TEACHER_NO_ACCESS);
    let rows;
    try {
      rows = parseEducation(body?.education);
    } catch (error) {
      if (error instanceof TeacherEducationValueError) throw new BadRequestException(error.message);
      throw error;
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.teacherEducation.deleteMany({ where: { teacherId: id } });
      await tx.teacherEducation.createMany({ data: rows.map((row) => ({ ...row, teacherId: id })) });
      return tx.teacherEducation.findMany({ where: { teacherId: id }, orderBy: { position: 'asc' }, select: EDUCATION_SELECT });
    });
  }

  remove(id: string) {
    return this.prisma.teacher.delete({ where: { id } });
  }
}
