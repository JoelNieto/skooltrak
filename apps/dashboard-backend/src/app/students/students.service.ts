import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import type { AuthUserContext } from '@/auth';
import { AuthService, OnboardingStep, sendUserInvitation } from '@/auth';
import { apiError } from '@/auth/errors';
import { Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Scope,
  UnauthorizedException,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import { Request } from 'express';
import * as QRCode from 'qrcode';
import { ACTIVE_ENROLLMENT, enrolledCourses, enrolledIn, syncStudentPlan } from '../courses/course-roster';
import { emailUnavailable, isOfAnotherOrganization, rethrowEmailTaken } from '../email-unavailable';
import { errorSummary } from '../error-summary';
import { PrismaService } from '../prisma.service';
import { listProfileReads, recordProfileReads } from '../profile-access/profile-access-log';
import { canManagePhotos, seesUnconsentedPhoto } from '../profile-photos/photo-permissions';
import { profileActions, profileTabs } from './student-profile-layout';
import { birthDayMonth, loggedSections, matchRow, maskDocumentId, sectionsFor, StudentRow, StudentSections, unreadableFields } from './student-profile';
import { CreateStudentInput } from './dto/create-student.input';
import { UpdateStudentInput } from './dto/update-student.input';
import { PLAN_METRIC_INCLUDE, withEffectiveMetric } from '../study-plans/plan-settings';
import { listOrderBy, ListSorts } from '../list-order';
import { nextStudentCode } from './student-code';
import { isPkPlan } from './student-level';
import {
  assertNewStudentComplete,
  missingOnUpdate,
  throwIfMissing,
} from './student-required';
import { normalizeEmergencyContacts } from './emergency-contacts';
import { profileHealth, RawProfileHealth } from './student-health';
import { pickFields, requireIds } from '@/auth/pick-fields';

export const STUDENT_DENIED = 'No tienes acceso a este estudiante';
export const PK_NO_ACCESS = 'Los estudiantes de PK no tienen acceso propio.';
export const REFS_DENIED = 'La escuela o el grupo no pertenecen a tu organización';
export const HOUSEHOLD_NOT_FOUND = 'Hogar no encontrado';
export const HOUSEHOLD_INCOMPLETE = 'El hogar necesita un nombre y una dirección.';

/** A student of a household as the Familia section lists them (PPL-002 FR .9). */
export interface HouseholdMember {
  id: string;
  name: string;
  school: { id: string; name: string };
  group: { id: string; name: string } | null;
}

/** The homeroom teacher as the profile selects them. */
interface HomeroomRow {
  id: string;
  firstName?: string;
  fatherName?: string;
  userId: string | null;
}

/** The caller's row for a student, the sections it allows and, for a teacher, the relationship. */
export interface StudentAccess {
  row: StudentRow;
  sections: StudentSections;
  homeroom: boolean;
  /** For a teacher: the student's active courses the caller teaches. */
  courseIds: string[];
}

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

const STAFF_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN', 'TEACHER']);

/**
 * Student lists and full records are for staff of the organization. Students and parents hold
 * VIEW_STUDENTS for other features, so the permission alone doesn't decide.
 */
export function isStudentStaff(user: AuthUserContext | undefined): boolean {
  return STAFF_ROLES.has(user?.role?.toUpperCase() ?? '');
}

/** Optional text columns store `null`, not an empty string, when left blank. */
function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** The contact list as the profile and the replace endpoint return it, in call order. */
const EMERGENCY_CONTACTS_SELECT = {
  select: { id: true, name: true, relationship: true, phone: true, priority: true },
  orderBy: { priority: 'asc' },
} satisfies Prisma.Student$emergencyContactsArgs;

/** The health record as the profile reads it with full access (PPL-002 FR .11). */
const HEALTH_PROFILE_SELECT = {
  bloodType: true,
  medications: true,
  emergencyPlanKey: true,
  emergencyPlanName: true,
  emergencyPlanMime: true,
  items: {
    select: { id: true, kind: true, name: true, severity: true, showInClassroom: true },
    orderBy: { position: 'asc' },
  },
} satisfies Prisma.Student$healthArgs['select'];

/** What a classroom-alerts row reads: whether a plan exists and the shown items by kind, name and severity (BR .7). */
const ALERTS_PROFILE_SELECT = {
  emergencyPlanKey: true,
  items: {
    where: { showInClassroom: true },
    select: { kind: true, name: true, severity: true },
    orderBy: { position: 'asc' },
  },
} satisfies Prisma.Student$healthArgs['select'];

/** The columns the list sorts by (the table's uiSortHeader keys). */
const STUDENT_SORTS = {
  name: (d) => [{ firstName: d }, { fatherName: d }],
  documentId: (d) => ({ documentId: d }),
  enrollmentStatus: (d) => ({ enrollmentStatus: d }),
  classGroup: (d) => ({ classGroup: { name: d } }),
  createdAt: (d) => ({ createdAt: d }),
} satisfies ListSorts<Prisma.StudentOrderByWithRelationInput>;

@Injectable({ scope: Scope.REQUEST })
export class StudentsService {
  private readonly logger = new Logger(StudentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  /**
   * Actor + organization pulled from the authenticated request. `BetterAuthGuard`
   * populates `req.user` as an `AuthUserContext`, whose id field is `userId`
   * (not `id`) — reading `id` silently yielded `undefined` for every actor.
   */
  /** The caller's organization; lists without one are refused. */
  private callerOrganization(): string {
    const { organizationId } = this.requestActor();
    if (!organizationId) throw new ForbiddenException(STUDENT_DENIED);
    return organizationId;
  }

  private requestActor(): { userId?: string; organizationId?: string } {
    const user = (this.request as { user?: AuthUserContext } | undefined)?.user;
    return { userId: user?.userId, organizationId: user?.organizationId ?? undefined };
  }
  async create(createStudentInput: CreateStudentInput) {
    const {
      email,
      schoolId,
      classGroupId,
      parentIds,
      firstName,
      middleName,
      fatherName,
      motherName,
      preferredName,
      enrolledAt,
      documentId,
      birthDate,
      gender,
      householdId,
      household,
      phone,
      enrollmentStatus,
      emergencyContacts,
      accommodations,
    } = createStudentInput;
    // FR .12: only an admin row writes learning supports; nothing is written otherwise.
    const callerRole = (this.request as { user?: AuthUserContext } | undefined)?.user?.role?.toUpperCase() ?? '';
    const callerIsAdmin = ADMIN_ROLES.has(callerRole);
    if (accommodations !== undefined && !callerIsAdmin) throw new ForbiddenException(STUDENT_DENIED);
    // The caller's organization, never the body's; the school and group must belong to it.
    const organizationId = await this.assertOrganizationRefs(schoolId, classGroupId);
    // BR .2: refuse an incomplete record before anything is written. `studentCode` is never read from the body.
    // BR .4: the household is an existing one or a new one sent inline; `'inline'` only stands for "present" here.
    assertNewStudentComplete({
      firstName,
      fatherName,
      documentId,
      birthDate,
      gender,
      classGroupId,
      enrollmentStatus,
      emergencyContacts,
      householdId: householdId || (household ? 'inline' : undefined),
    });
    // An existing household must belong to the caller's organization; a new one needs a name and an address.
    if (householdId) await this.assertHouseholdInOrganization(householdId, organizationId);
    else if (!household?.name?.trim() || !household.address?.trim()) throw new BadRequestException(HOUSEHOLD_INCOMPLETE);
    // BR .5: 1 to 5 contacts with a name and a phone; a missing or empty list was refused above.
    const contactRows = normalizeEmergencyContacts(emergencyContacts);
    const guardianIds = await this.guardiansInOrganization(parentIds, organizationId);
    if (email) await this.assertNotPk(classGroupId);

    const role = await this.prisma.role.findFirstOrThrow({
      where: {
        organizationId: null,
        name: 'STUDENT',
      },
    });

    // Get organization name for the welcome email
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    });

    // Random, high-entropy placeholder secret. Never derived from the document
    // ID (which is low-entropy and often known). The account is only usable once
    // the user sets their own password via the invitation reset link.
    const hashedPassword = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);

    const existingUser = email
      ? await this.prisma.user.findUnique({
          where: { email },
          include: { student: true },
        })
      : null;

    // An account with a student record is not reused, nor is another organization's.
    if (existingUser && (existingUser.student || isOfAnotherOrganization(existingUser, organizationId))) {
      throw emailUnavailable();
    }

    let user: { id: string } | undefined;
    if (email) {
      if (existingUser) {
        await this.prisma.user.update({
          where: { id: existingUser.id },
          data: {
            firstName,
            lastName: fatherName,
            name: `${firstName} ${fatherName}`,
            organizationId,
            roleId: role.id,
            password: hashedPassword,
            onboardingStep: OnboardingStep.COMPLETED, // Admin-created students skip onboarding
          },
        });
        user = { id: existingUser.id };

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
              accountId: existingUser.id,
              providerId: 'credential',
              userId: existingUser.id,
              password: hashedPassword,
            },
          });
        }
      } else {
        user = await this.prisma.user.create({
          data: {
            firstName,
            lastName: fatherName,
            name: `${firstName} ${fatherName}`,
            email: email,
            color: this.getRandomPastelColor(),
            password: hashedPassword,
            organizationId,
            roleId: role.id,
            emailVerified: false, // Will be verified when user clicks the email link
            onboardingStep: OnboardingStep.COMPLETED, // Admin-created students skip onboarding
          },
        }).catch(rethrowEmailTaken);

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
    }

    // Convert birthDate properly - handle both Date and string
    const parsedBirthDate = birthDate instanceof Date ? birthDate : new Date(birthDate);

    const studentData = {
      firstName,
      middleName: blankToNull(middleName),
      fatherName,
      motherName: blankToNull(motherName),
      preferredName: blankToNull(preferredName),
      enrolledAt: enrolledAt ? new Date(enrolledAt) : null,
      documentId,
      enrollmentCode: await this.generateEnrollmentCode(),
      birthDate: parsedBirthDate,
      gender,
      // The address and home phone are the household's (BR .4); `students.address` is no longer written.
      phone: blankToNull(phone),
      enrollmentStatus: enrollmentStatus || 'ACTIVE',
      emergencyContacts: { create: contactRows },
      accommodations: (accommodations ?? '').trim(),
      userId: user?.id ?? null,
      organizationId,
      schoolId,
      classGroupId: classGroupId || null,
      parents: guardianIds?.length ? { connect: guardianIds.map((id) => ({ id })) } : undefined,
    };

    try {
      // Enroll the student in their plan's courses in the same transaction (ACA-001 BR .15).
      // The student code comes from the organization's sequence in the same transaction (PPL-002 BR .1).
      const student = await this.prisma.$transaction(async (tx) => {
        const studentCode = await nextStudentCode(tx, organizationId);
        // A new household is created with the student, so a failure leaves neither.
        const assignedHouseholdId =
          householdId ||
          (
            await tx.household.create({
              data: {
                organizationId,
                name: household!.name.trim(),
                address: household!.address.trim(),
                phone: household!.phone?.trim() ?? '',
              },
              select: { id: true },
            })
          ).id;
        const created = await tx.student.create({
          data: { ...studentData, studentCode, householdId: assignedHouseholdId },
          include: { classGroup: true, user: true, parents: true },
        });
        await syncStudentPlan(tx, created.id, created.classGroupId);
        return created;
      });

      // Ids only: the payload holds a minor's identity and health data.
      this.logger.log(`Student ${student.id} created in organization ${organizationId}`);

      if (classGroupId) {
        await this.recordClassGroupChange(student.id, classGroupId, 'create');
      }

      // Send welcome invitation email (only when the student has an auth user).
      if (email) {
        try {
          await sendUserInvitation({
            prisma: this.prisma,
            email,
            name: `${firstName} ${fatherName}`,
            role: 'student',
            organizationName: organization?.name || 'Skooltrak',
          });
          await this.prisma.invitationStatus.upsert({
            where: { userId: user.id },
            create: { userId: user.id, status: 'SENT' },
            update: { status: 'SENT' },
          });
          await this.prisma.onboardingAuditLog.create({
            data: {
              action: 'INVITATION_CREATED',
              userId: user.id,
              organizationId,
              detail: `email=${email}`,
            },
          });
          this.logger.log(`Welcome invitation sent to student ${student.id}`);
        } catch (emailError) {
          // Record the failure so admins can see + retry; don't fail the creation.
          await this.prisma.invitationStatus.upsert({
            where: { userId: user.id },
            create: { userId: user.id, status: 'FAILED', detail: (emailError as Error).message },
            update: { status: 'FAILED', detail: (emailError as Error).message },
          });
          await this.prisma.onboardingAuditLog.create({
            data: {
              action: 'INVITATION_EMAIL_FAILED',
              userId: user.id,
              organizationId,
              detail: `create: ${(emailError as Error).message}`,
            },
          });
          this.logger.error(`Failed to send welcome invitation to student ${student.id}: ${errorSummary(emailError)}`);
        }
      }


      // The default column value is not shown to rows that may not read it.
      if (!callerIsAdmin) delete (student as { accommodations?: string }).accommodations;
      return student;
    } catch (error) {
      this.logger.error(`Prisma error creating student: ${errorSummary(error)}`);
      throw error;
    }
  }

  /** The guardian ids sent, once each; 404 unless every one is of the organization. */
  private async guardiansInOrganization(
    parentIds: string[] | null | undefined,
    organizationId: string | null | undefined,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<string[] | undefined> {
    if (parentIds === undefined || parentIds === null) return undefined;
    const ids = requireIds(parentIds, 'parentIds');
    if (ids.length) {
      const found = await db.parent.count({ where: { id: { in: ids }, organizationId: organizationId ?? '' } });
      if (found !== ids.length) throw new NotFoundException(apiError('users.guardianNotFound'));
    }
    return ids;
  }

  /** BR .3: a student whose group's plan is a PK level has no login of their own. */
  private async assertNotPk(classGroupId: string | null | undefined): Promise<void> {
    if (!classGroupId) return;
    const group = await this.prisma.classGroup.findUnique({
      where: { id: classGroupId },
      select: { studyPlan: { select: { name: true, shortName: true, degree: { select: { name: true, shortName: true } } } } },
    });
    if (isPkPlan(group?.studyPlan)) throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: PK_NO_ACCESS, code: 'PK_NO_ACCESS' });
  }

  /** `404` unless the household exists in the organization (another organization's household is never revealed). */
  private async assertHouseholdInOrganization(householdId: string, organizationId: string): Promise<void> {
    const found = await this.prisma.household.findFirst({ where: { id: householdId, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException(HOUSEHOLD_NOT_FOUND);
  }

  getRandomPastelColor() {
    const hue = Math.floor(Math.random() * 360);
    return `hsl(${hue}, 70%, 70%)`;
  }

  /**
   * Generates a unique, human-friendly enrollment code for parent self-linking.
   * Reusable (one code per student) and regenerable/revocable by the school.
   */
  private async generateEnrollmentCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomBytes(5)
        .toString('base64')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8);
      const existing = await this.prisma.student.findUnique({ where: { enrollmentCode: code } });
      if (!existing) return code;
    }
    throw new Error('No se pudo generar un código de matrícula único');
  }

  /**
   * Returns the student's current enrollment code (for school staff to share with the parent).
   */
  async getEnrollmentCode(id: string) {
    await this.assertInCallerOrganization(id);
    return this.prisma.student.findUniqueOrThrow({
      where: { id },
      select: { id: true, enrollmentCode: true, enrollmentCodeGeneratedAt: true },
    });
  }

  /** Enrollment codes are parent-linking credentials: only for students of the caller's organization. */
  /** The caller's organization, after checking that the school (and class group) belong to it. */
  private async assertOrganizationRefs(schoolId: string, classGroupId?: string | null): Promise<string> {
    const { organizationId } = this.requestActor();
    if (!organizationId) throw new ForbiddenException(REFS_DENIED);
    const school = await this.prisma.school.findFirst({ where: { id: schoolId, organizationId }, select: { id: true } });
    if (!school) throw new ForbiddenException(REFS_DENIED);
    if (classGroupId) {
      const group = await this.prisma.classGroup.findFirst({
        where: { id: classGroupId, organizationId, schoolId },
        select: { id: true },
      });
      if (!group) throw new ForbiddenException(REFS_DENIED);
    }
    return organizationId;
  }

  /**
   * Who the caller is to this student, per the matrix of PPL-001 §2 (first row that matches):
   * admin of the organization, linked parent, the student, staff holding MANAGE_STUDENTS, or a
   * teacher of the student (the TEACHER role, or any role that has a Teacher record teaching them). Throws 403 for anyone else, an unrelated teacher included (BR .2).
   * Parents can span organizations (BR-HOM-001.9).
   */
  async resolveAccess(id: string): Promise<StudentAccess> {
    const user = (this.request as { user?: AuthUserContext } | undefined)?.user;
    if (!user?.userId) throw new ForbiddenException(STUDENT_DENIED);
    const student = await this.prisma.student.findUnique({
      where: { id },
      select: {
        organizationId: true,
        userId: true,
        parents: { where: { userId: user.userId }, select: { id: true } },
        classGroup: { select: { teacher: { select: { userId: true } } } },
      },
    });
    if (!student) throw new ForbiddenException(STUDENT_DENIED);
    const row = matchRow(user, student);
    if (!row) throw new ForbiddenException(STUDENT_DENIED);
    if (row !== 'teacher') return { row, sections: sectionsFor(row, false, user.permissions), homeroom: false, courseIds: [] };

    // Teacher: the homeroom teacher of the student's group, or the teacher of an active course.
    const homeroom = student.classGroup?.teacher?.userId === user.userId;
    const enrollments = await this.prisma.courseEnrollment.findMany({
      where: {
        studentId: id,
        ...ACTIVE_ENROLLMENT,
        course: { teacher: { userId: user.userId, organizationId: student.organizationId } },
      },
      select: { courseId: true },
    });
    const courseIds = enrollments.map((e) => e.courseId);
    if (!homeroom && !courseIds.length) throw new ForbiddenException(STUDENT_DENIED);
    return { row, sections: sectionsFor(row, homeroom, user.permissions), homeroom, courseIds };
  }

  /**
   * The students of a household the caller could open, as the Familia section lists them (PPL-002 FR .9): a
   * batch equivalent of `resolveAccess` (same `matchRow`, and for a teacher the same relationship rule), in two
   * queries however many students the household has. `excludeId` leaves the viewed student out.
   */
  async householdStudents(householdId: string, organizationId: string, excludeId?: string): Promise<HouseholdMember[]> {
    const user = (this.request as { user?: AuthUserContext } | undefined)?.user;
    if (!user?.userId) return [];
    const students = await this.prisma.student.findMany({
      where: { householdId, organizationId, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: {
        id: true,
        firstName: true,
        fatherName: true,
        organizationId: true,
        userId: true,
        school: { select: { id: true, name: true } },
        classGroup: { select: { id: true, name: true, teacher: { select: { userId: true } } } },
        parents: { where: { userId: user.userId }, select: { id: true } },
      },
      orderBy: [{ firstName: 'asc' }, { fatherName: 'asc' }],
    });
    const candidates = students.filter((student) => matchRow(user, student));
    const teacherCandidates = candidates.filter((student) => matchRow(user, student) === 'teacher');
    // A teacher opens a student they have as homeroom or in an active course (BR .2).
    const taught = new Set<string>();
    if (teacherCandidates.length) {
      const enrollments = await this.prisma.courseEnrollment.findMany({
        where: {
          studentId: { in: teacherCandidates.map((student) => student.id) },
          ...ACTIVE_ENROLLMENT,
          course: { teacher: { userId: user.userId, organizationId } },
        },
        select: { studentId: true },
      });
      for (const enrollment of enrollments) taught.add(enrollment.studentId);
    }
    return candidates
      .filter((student) => matchRow(user, student) !== 'teacher' || student.classGroup?.teacher?.userId === user.userId || taught.has(student.id))
      .map((student) => ({
        id: student.id,
        name: `${student.firstName} ${student.fatherName}`,
        school: student.school,
        group: student.classGroup ? { id: student.classGroup.id, name: student.classGroup.name } : null,
      }));
  }

  /** The caller's own Student record in their organization (`GET /students/me`); 404 without one. */
  async findOwnId(user: AuthUserContext | undefined): Promise<{ id: string }> {
    const student = user?.userId && user.organizationId
      ? await this.prisma.student.findFirst({ where: { userId: user.userId, organizationId: user.organizationId }, select: { id: true } })
      : null;
    if (!student) throw new NotFoundException('No tienes un perfil de estudiante');
    return student;
  }

  /** Throws 403 unless the caller may open this student's profile. */
  async assertCanRead(id: string): Promise<StudentRow> {
    return (await this.resolveAccess(id)).row;
  }

  async assertInCallerOrganization(id: string): Promise<void> {
    const { organizationId } = this.requestActor();
    if (!organizationId) throw new ForbiddenException('El estudiante no pertenece a tu organización');
    const student = await this.prisma.student.findUnique({ where: { id }, select: { organizationId: true } });
    if (!student) throw new NotFoundException('Estudiante no encontrado');
    if (student.organizationId !== organizationId) {
      throw new ForbiddenException('El estudiante no pertenece a tu organización');
    }
  }

  /**
   * Regenerates (revokes) a student's enrollment code. The previous code becomes invalid.
   */
  async regenerateEnrollmentCode(id: string) {
    await this.assertInCallerOrganization(id);
    const code = await this.generateEnrollmentCode();
    const updated = await this.prisma.student.update({
      where: { id },
      data: { enrollmentCode: code, enrollmentCodeGeneratedAt: new Date() },
      select: { id: true, enrollmentCode: true, enrollmentCodeGeneratedAt: true, organizationId: true },
    });
    await this.prisma.onboardingAuditLog.create({
      data: {
        action: 'ENROLLMENT_CODE_REGENERATED',
        userId: null,
        organizationId: updated.organizationId,
        detail: `studentId=${id}`,
      },
    });
    return updated;
  }

  async findAll(fetchDataInput: FetchDataQueryDto) {
    const { skip, pageSize, page, search, orderBy, orderDirection } = fetchDataInput;
    const req = this.request;
    const { organizationId } = req.user as any;

    const where: Prisma.StudentWhereInput = {
      organizationId,
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: 'insensitive' } },
              { fatherName: { contains: search, mode: 'insensitive' } },
              { motherName: { contains: search, mode: 'insensitive' } },
              { preferredName: { contains: search, mode: 'insensitive' } },
              { studentCode: { contains: search, mode: 'insensitive' } },
              { documentId: { contains: search, mode: 'insensitive' } },
              { user: { email: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.student.findMany({
        where,
        include: { classGroup: true, user: true },
        skip,
        take: pageSize,
        orderBy: listOrderBy<Prisma.StudentOrderByWithRelationInput>({ orderBy, orderDirection }, STUDENT_SORTS, {
          orderBy: 'name',
          orderDirection: 'asc',
        }),
      }),
      this.prisma.student.count({ where }),
    ]);
    return new PaginatedResponseDto(data, total, page, pageSize);
  }

  getCount(fetchDataInput: FetchDataQueryDto) {
    const { search } = fetchDataInput;
    const req = this.request;
    const { organizationId } = req.user as any;
    return this.prisma.student.count({
      where: {
        organizationId,
        OR: [
          { user: { firstName: { contains: search, mode: 'insensitive' } } },
          { user: { lastName: { contains: search, mode: 'insensitive' } } },
          { user: { email: { contains: search, mode: 'insensitive' } } },
        ],
      },
    });
  }

  findManyBySchoolId(schoolId: string) {
    return this.prisma.student.findMany({
      where: { schoolId, organizationId: this.callerOrganization() },
      include: { classGroup: true, user: true },
    });
  }

  findManyByCourseId(courseId: string) {
    return this.prisma.student.findMany({
      where: enrolledIn(courseId),
      include: { classGroup: true, user: true },
      orderBy: { user: { firstName: 'asc' } },
    });
  }

  findManyByClassGroupId(groupId: string) {
    return this.prisma.student.findMany({
      where: { classGroupId: groupId, organizationId: this.callerOrganization() },
      include: { classGroup: true, user: true },
      orderBy: { user: { firstName: 'asc' } },
    });
  }

  async getStudentsGrades(id: string, periodId?: string) {
    const courses = await this.prisma.course.findMany({
      where: enrolledCourses({ id }),
      orderBy: {
        createdAt: 'asc',
      },
    });

    const courseIds = courses.map((c) => c.id);

    if (courseIds.length === 0) {
      return [];
    }

    // Build grade filter: always filter by published, optionally by periodId
    const where: any = {
      courseId: { in: courseIds },
      published: true,
    };

    if (periodId) {
      where.periodId = periodId;
    }

    // Fetch grades for all courses
    const grades = await this.prisma.grade.findMany({
      where,
      include: {
        studentGrades: {
          where: {
            studentId: id,
          },
        },
        bucket: true,
        period: true,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    // Group grades by courseId
    const gradesByCourse = new Map<string, typeof grades>();
    grades.forEach((grade) => {
      const existing = gradesByCourse.get(grade.courseId);
      if (existing) {
        existing.push(grade);
      } else {
        gradesByCourse.set(grade.courseId, [grade]);
      }
    });

    // Attach grades to courses
    return courses.map((course) => ({
      ...course,
      grades: gradesByCourse.get(course.id) || [],
    }));
  }

  /**
   * The student profile: only the sections the caller's row allows (PPL-001 BR .1). Hidden columns
   * are never selected, and hidden sections are absent from the result, not empty. `courses` are read
   * from the student's active roster entries (ACA-001 BR .15).
   */
  async findOne(id: string) {
    const { row, sections, courseIds } = await this.resolveAccess(id);
    const actorId = this.requestActor().userId;
    const caller = (this.request as { user?: AuthUserContext }).user;
    const own = sections.grades === 'own';
    const isAdmin = row === 'admin';
    // Display fields only; contact details of the account ride along with the contact section.
    const userSelect = {
      id: true,
      name: true,
      image: true,
      color: true,
      ...(sections.contact === 'full' ? { email: true, emailVerified: true } : {}),
    };
    const select = {
      id: true,
      firstName: true,
      middleName: true,
      fatherName: true,
      motherName: true,
      // Name-level facts, read by every row (PPL-001 matrix: "Name, preferred name, group, status, code").
      preferredName: true,
      studentCode: true,
      enrolledAt: true,
      gender: true,
      enrollmentStatus: true,
      organizationId: true,
      schoolId: true,
      classGroupId: true,
      userId: true,
      photoKey: true,
      photoUpdatedAt: true,
      // Always read: it decides whether the photo is returned at all; the section only if the caller may read it.
      photoConsent: {
        select: {
          status: true,
          grantedAt: true,
          grantedByParent: { select: { id: true, firstName: true, fatherName: true } },
        },
      },
      createdAt: true,
      updatedAt: true,
      ...(sections.documentId !== 'none' ? { documentId: true } : {}),
      ...(sections.birthDate !== 'none' ? { birthDate: true } : {}),
      ...(sections.contact === 'full' ? { phone: true } : {}),
      // The family address and home phone are the household's (BR .4); the review flag is for the rows that may fix it.
      ...(sections.household !== 'none'
        ? { household: { select: { id: true, name: true, address: true, phone: true, ...(sections.household === 'edit' ? { addressNeedsReview: true } : {}) } } }
        : {}),
      ...(sections.supports !== 'none' ? { accommodations: true } : {}),
      ...(sections.emergencyContacts === 'full' ? { emergencyContacts: EMERGENCY_CONTACTS_SELECT } : {}),
      // Full access reads the record; `alerts` rows get only the shown items, so nothing else leaves the database (BR .7).
      ...(sections.health === 'full' ? { health: { select: HEALTH_PROFILE_SELECT } } : {}),
      ...(sections.health === 'alerts' ? { health: { select: ALERTS_PROFILE_SELECT } } : {}),
      ...(isAdmin ? { enrollmentCode: true, enrollmentCodeGeneratedAt: true } : {}),
      classGroup: {
        include: {
          studyPlan: { include: PLAN_METRIC_INCLUDE },
          // The homeroom teacher's name for the header (PPL-002 FR .1); the account only decides the action.
          teacher: { select: { id: true, firstName: true, fatherName: true, userId: true } },
        },
      },
      courseEnrollments: {
        where: { ...ACTIVE_ENROLLMENT, ...(own ? { courseId: { in: courseIds } } : {}) },
        include: {
          course: {
            include: {
              subject: true,
              teacher: isAdmin
                ? { include: { user: true } }
                : { select: { id: true, firstName: true, fatherName: true, user: { select: userSelect } } },
            },
          },
        },
        orderBy: { course: { subject: { name: 'asc' } } },
      },
      user: isAdmin ? true : { select: userSelect },
      // Contact details only: the personal profile (document, occupation, address) stays with the parent.
      parents: {
        select: {
          id: true,
          firstName: true,
          fatherName: true,
          relationship: true,
          userId: true,
          ...(sections.guardianContact === 'full' ? { phone: true, email: true } : {}),
        },
        orderBy: { createdAt: 'asc' },
      },
      ...(sections.grades !== 'none'
        ? {
            studentGrades: {
              where: own ? { grade: { courseId: { in: courseIds } } } : undefined,
              include: {
                grade: { include: { period: true, bucket: true, course: { include: { subject: true } } } },
              },
            },
          }
        : {}),
    } satisfies Prisma.StudentSelect;

    // The select is built per row, so its result type is too wide to name: read it loosely.
    const { courseEnrollments, ...student } = (await this.prisma.student.findUniqueOrThrow({
      where: { id },
      select,
    })) as unknown as Record<string, any> & {
      courseEnrollments: { course: unknown }[];
      classGroup: Parameters<typeof withEffectiveMetric>[0] & Record<string, unknown>;
    };

    // Image consent (FR .10, BR .8): no row is PENDING. Callers who may not see an unconsented photo
    // learn neither the status nor that a photo exists.
    const consent = student['photoConsent'] as {
      status: string;
      grantedAt: Date | null;
      grantedByParent: { id: string; firstName: string; fatherName: string } | null;
    } | null;
    delete student['photoConsent'];
    if ((consent?.status ?? 'PENDING') !== 'GRANTED' && !seesUnconsentedPhoto(row, (this.request as { user?: AuthUserContext }).user as AuthUserContext)) {
      student['photoKey'] = null;
    }
    if (sections.photoConsent !== 'none') {
      student['photoConsent'] = {
        status: consent?.status ?? 'PENDING',
        grantedBy: consent?.grantedByParent
          ? { id: consent.grantedByParent.id, name: `${consent.grantedByParent.firstName} ${consent.grantedByParent.fatherName}` }
          : null,
        grantedAt: consent?.grantedAt ?? null,
      };
    }
    // The storage key never leaves the server; the plan is opened through `GET :id/health/plan-url`.
    if (sections.health !== 'none') {
      student['health'] = profileHealth(sections.health, row !== 'self', (student['health'] ?? null) as RawProfileHealth | null);
    }
    if (sections.documentId === 'masked') student['documentId'] = maskDocumentId(String(student['documentId']));
    if (sections.birthDate === 'dayMonth') {
      student['birthDayMonth'] = birthDayMonth(student['birthDate']);
      delete student['birthDate'];
    }
    const { teacher: homeroomRow, ...groupRest } = (student['classGroup'] ?? {}) as { teacher?: HomeroomRow | null };
    const classGroup = student['classGroup'] && {
      ...groupRest,
      studyPlan: withEffectiveMetric(student['classGroup'].studyPlan),
    };
    const homeroomTeacher = homeroomRow
      ? { id: homeroomRow.id, name: [homeroomRow.firstName, homeroomRow.fatherName].filter(Boolean).join(' ') }
      : null;
    // Full health or guardian contact read by anyone but the family: one log row per section (FR .6).
    await recordProfileReads(this.prisma, this.logger, {
      organizationId: String(student['organizationId']),
      subjectType: 'STUDENT',
      subjectId: id,
      actorId: actorId!,
      sections: loggedSections(row, sections),
    });
    // A pending guardian proposal is shown to reviewers only (PPL-001 FR .11, §7).
    const reviewer = row !== 'guardian' && row !== 'self' && canManagePhotos(caller);
    const photoProposalPending = reviewer
      ? (await this.prisma.studentPhotoProposal.count({
          where: { studentId: id, organizationId: String(student['organizationId']), status: 'PENDING' },
        })) > 0
      : undefined;
    const parents = (student['parents'] ?? []) as { userId: string | null }[];
    // The household with the siblings the caller could open themselves (FR .9).
    const household = student['household'] as Record<string, unknown> | undefined;
    if (household) {
      student['household'] = {
        ...household,
        siblings: await this.householdStudents(String(household['id']), String(student['organizationId']), id),
      };
    }
    return {
      ...student,
      classGroup,
      homeroomTeacher,
      courses: courseEnrollments.map((e) => e.course),
      sections,
      // The page renders these; it derives no role (PPL-002 FR .1, .4). `viewer` is the caller's row.
      viewer: row,
      tabs: profileTabs(row, sections),
      actions: profileActions({
        studentId: id,
        row,
        sections,
        user: caller,
        courseIds,
        guardianWithAccount: parents.some((p) => !!p.userId),
        homeroomReachable: !!homeroomRow?.userId,
      }),
      ...(photoProposalPending === undefined ? {} : { photoProposalPending }),
    };
  }

  /** The profile activity log of a student: admins of the student's organization only (FR .6, BR .4). */
  async activity(id: string, query: FetchDataQueryDto) {
    const user = (this.request as { user?: AuthUserContext } | undefined)?.user;
    const student = user?.userId
      ? await this.prisma.student.findUnique({ where: { id }, select: { organizationId: true } })
      : null;
    if (!student || !ADMIN_ROLES.has(user?.role?.toUpperCase() ?? '') || student.organizationId !== user?.organizationId) {
      throw new ForbiddenException(STUDENT_DENIED);
    }
    return listProfileReads(this.prisma, { organizationId: student.organizationId, subjectType: 'STUDENT', subjectId: id }, query);
  }

  /**
   * Replaces the student's whole emergency-contact list in one transaction (PPL-002 FR .10, BR .5): the
   * old rows are deleted and the new ones inserted, so a failure leaves the old list. Admins and staff
   * with MANAGE_STUDENTS of the student's organization only (PPL-001 matrix, "Emergency contacts: edit").
   * `outer` joins an open transaction (applying a change request).
   */
  async replaceEmergencyContacts(id: string, input: unknown, outer?: Prisma.TransactionClient) {
    await this.assertInCallerOrganization(id);
    const { row } = await this.resolveAccess(id);
    if (row !== 'admin' && row !== 'staff') throw new ForbiddenException(STUDENT_DENIED);
    const rows = normalizeEmergencyContacts(input);
    return this.inTransaction(outer, async (tx) => {
      await tx.emergencyContact.deleteMany({ where: { studentId: id } });
      await tx.emergencyContact.createMany({ data: rows.map((contact) => ({ ...contact, studentId: id })) });
      return tx.emergencyContact.findMany({
        where: { studentId: id },
        select: EMERGENCY_CONTACTS_SELECT.select,
        orderBy: EMERGENCY_CONTACTS_SELECT.orderBy,
      });
    });
  }

  /**
   * Runs `work` in the caller's transaction when there is one (a change request applies several writes atomically,
   * PPL-002 FR .13), else in a new one.
   */
  private inTransaction<T>(outer: Prisma.TransactionClient | undefined, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return outer ? work(outer) : this.prisma.$transaction(work);
  }

  /**
   * Links an existing guardian of the organization to the student (PPL-002 FR .9, *Vincular acudiente existente*):
   * admins and staff with MANAGE_STUDENTS of the student's organization. A guardian without a household takes the
   * student's. Linking twice is a no-op. Returns the student's guardians.
   */
  async linkGuardian(id: string, parentId: string) {
    const { organizationId, householdId, sections } = await this.assertCanManageGuardians(id);
    const parent = await this.prisma.parent.findFirst({ where: { id: parentId, organizationId }, select: { id: true, householdId: true } });
    if (!parent) throw new NotFoundException(apiError('users.guardianNotFound'));
    await this.prisma.parent.update({
      where: { id: parentId },
      data: { students: { connect: { id } }, ...(parent.householdId ? {} : { householdId }) },
      select: { id: true },
    });
    return this.guardiansOf(id, sections);
  }

  /** Removes the guardian–student link (*Desvincular*); the guardian and their other children stay. Returns the student's guardians. */
  async unlinkGuardian(id: string, parentId: string) {
    const { organizationId, sections } = await this.assertCanManageGuardians(id);
    const parent = await this.prisma.parent.findFirst({ where: { id: parentId, organizationId }, select: { id: true } });
    if (!parent) throw new NotFoundException(apiError('users.guardianNotFound'));
    await this.prisma.parent.update({ where: { id: parentId }, data: { students: { disconnect: { id } } }, select: { id: true } });
    return this.guardiansOf(id, sections);
  }

  /** Only admin and staff rows of the student's organization manage guardian links (MANAGE_STUDENTS is the route's guard). */
  private async assertCanManageGuardians(id: string) {
    await this.assertInCallerOrganization(id);
    const { row, sections } = await this.resolveAccess(id);
    if (row !== 'admin' && row !== 'staff') throw new ForbiddenException(STUDENT_DENIED);
    const { organizationId, householdId } = await this.prisma.student.findUniqueOrThrow({ where: { id }, select: { organizationId: true, householdId: true } });
    return { organizationId, householdId, sections };
  }

  /** The student's guardians as the profile lists them: contact details only for rows that read them. */
  private guardiansOf(id: string, sections: StudentSections) {
    return this.prisma.parent.findMany({
      where: { students: { some: { id } } },
      select: {
        id: true,
        firstName: true,
        fatherName: true,
        relationship: true,
        userId: true,
        ...(sections.guardianContact === 'full' ? { phone: true, email: true } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** `outer` joins an open transaction (applying a change request, PPL-002 FR .13); the reviewer is the request's user. */
  async update(id: string, updateStudentInput: UpdateStudentInput, outer?: Prisma.TransactionClient) {
    const db = outer ?? this.prisma;
    await this.assertInCallerOrganization(id);
    // Fields the caller's row can't read in full are never written: their form didn't receive them.
    const { row: callerRow, sections } = await this.resolveAccess(id);
    const { email, parentIds, birthDate: submittedBirthDate, ...rest } = updateStudentInput;
    // FR .12: a row without `edit` on supports is refused before anything is written.
    if (rest.accommodations !== undefined && sections.supports !== 'edit') throw new ForbiddenException(STUDENT_DENIED);
    const unreadable = unreadableFields(sections);
    for (const field of unreadable) delete (rest as Record<string, unknown>)[field];
    const birthDate = unreadable.includes('birthDate') ? undefined : submittedBirthDate;
    if (rest.classGroupId) {
      const { schoolId } = await db.student.findUniqueOrThrow({ where: { id }, select: { schoolId: true } });
      await this.assertOrganizationRefs(schoolId, rest.classGroupId);
    }

    // Build update data, only including defined fields
    const updateData: Record<string, unknown> = {};

    // Only add fields that are explicitly provided
    if (rest.firstName !== undefined) updateData.firstName = rest.firstName;
    if (rest.middleName !== undefined) updateData.middleName = blankToNull(rest.middleName);
    if (rest.fatherName !== undefined) updateData.fatherName = rest.fatherName;
    if (rest.motherName !== undefined) updateData.motherName = blankToNull(rest.motherName);
    if (rest.preferredName !== undefined) updateData.preferredName = blankToNull(rest.preferredName);
    if (rest.enrolledAt !== undefined) updateData.enrolledAt = rest.enrolledAt ? new Date(rest.enrolledAt) : null;
    // `studentCode` is read-only (BR .1): never copied from the body.
    if (rest.documentId !== undefined) updateData.documentId = rest.documentId;
    if (birthDate !== undefined) updateData.birthDate = new Date(birthDate);
    if (rest.gender !== undefined) updateData.gender = rest.gender;
    if (rest.phone !== undefined) updateData.phone = blankToNull(rest.phone);
    if (rest.accommodations !== undefined) updateData.accommodations = rest.accommodations.trim();
    if (rest.classGroupId !== undefined) updateData.classGroupId = rest.classGroupId || null;
    if (rest.enrollmentStatus !== undefined) updateData.enrollmentStatus = rest.enrollmentStatus;

    // BR .4: the household is checked only when the request carries it (the changed-fields rule of BR .2).
    // Moving a student to another household is for the rows that edit households; resending the current one is a no-op.
    if (rest.householdId !== undefined) {
      const { householdId: currentHouseholdId, organizationId } = await db.student.findUniqueOrThrow({
        where: { id },
        select: { householdId: true, organizationId: true },
      });
      // A blank id is refused by the required-fields check below ("Asigna un hogar al estudiante.").
      const requested = rest.householdId?.trim();
      const moved = requested !== currentHouseholdId;
      if (moved && sections.household !== 'edit') throw new ForbiddenException(STUDENT_DENIED);
      if (moved && requested) {
        await this.assertHouseholdInOrganization(requested, organizationId);
        updateData.householdId = requested;
      }
    }

    // BR .2: only what the request carries is checked, so an incomplete legacy record can still be saved
    // when other fields change; clearing a required field, or leaving a non-candidate without a group, is refused.
    throwIfMissing(
      await missingOnUpdate(
        {
          firstName: rest.firstName,
          fatherName: rest.fatherName,
          documentId: rest.documentId,
          birthDate,
          gender: rest.gender,
          classGroupId: rest.classGroupId,
          enrollmentStatus: rest.enrollmentStatus,
          householdId: rest.householdId,
        },
        () => db.student.findUniqueOrThrow({ where: { id }, select: { classGroupId: true, enrollmentStatus: true } }),
      ),
    );

    // If parentIds is provided, update the relationship
    if (parentIds !== undefined) {
      const guardianIds = await this.guardiansInOrganization(parentIds, this.requestActor().organizationId, db);
      updateData.parents = {
        set: guardianIds?.map((parentId) => ({ id: parentId })),
      };
    }

    // A class-group change moves the student's plan enrollments in the same transaction
    // (ACA-001 BR .15).
    const updated = await this.inTransaction(outer, async (tx) => {
      const row = await tx.student.update({
        where: { id },
        data: updateData,
        // Guardian phones and emails stay with the rows that may read them.
        include: {
          classGroup: true,
          user: true,
          parents:
            callerRow === 'admin'
              ? true
              : {
                  select: {
                    id: true,
                    firstName: true,
                    fatherName: true,
                    relationship: true,
                    ...(sections.guardianContact === 'full' ? { phone: true, email: true } : {}),
                  },
                },
        },
      });
      if (rest.classGroupId !== undefined) await syncStudentPlan(tx, id, row.classGroupId);
      return row;
    });



    if (rest.classGroupId !== undefined) {
      const actorId = this.requestActor().userId;
      await this.recordClassGroupChange(id, rest.classGroupId || null, 'update', actorId);
    }

    if (sections.supports === 'none') delete (updated as { accommodations?: string }).accommodations;
    return updated;
  }

  /**
   * Record a class-group progression change: close any open history row for
   * the student and open a new one for `newClassGroupId` (or just close when
   * cleared). The current `Student.classGroupId` remains the live pointer.
   */
  private async recordClassGroupChange(
    studentId: string,
    newClassGroupId: string | null,
    reason: string,
    createdById?: string,
  ) {
    if (newClassGroupId) {
      const group = await this.prisma.classGroup.findUnique({
        where: { id: newClassGroupId },
        select: { schoolId: true, organizationId: true },
      });
      if (!group) return;
      await this.prisma.studentClassGroupHistory.updateMany({
        where: { studentId, endedAt: null },
        data: { endedAt: new Date() },
      });
      await this.prisma.studentClassGroupHistory.create({
        data: {
          studentId,
          classGroupId: newClassGroupId,
          schoolId: group.schoolId,
          organizationId: group.organizationId,
          reason,
          createdById: createdById ?? null,
        },
      });
    } else {
      await this.prisma.studentClassGroupHistory.updateMany({
        where: { studentId, endedAt: null },
        data: { endedAt: new Date() },
      });
    }
  }

  /**
   * Issue a fresh single-use QR child-connect token for the student and render
   * it as a printable PNG (welcome letters / report cards). Issuing rotates any
   * previously issued unconsumed token for this student. Returns the raw PNG
   * bytes plus the encoded connect URL.
   */
  async getConnectTokenQrPng(id: string): Promise<{ png: Buffer; url: string }> {
    const { userId, organizationId } = this.requestActor();
    if (!organizationId || !userId) {
      throw new UnauthorizedException('No autenticado');
    }
    const { url } = await this.authService.issueChildConnectToken(id, organizationId, userId);
    const png = await QRCode.toBuffer(url, {
      type: 'png',
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
    return { png, url };
  }

  /**
   * Upgrade a profile-only (parent-proxy) student into an independent account:
   * create the auth `User` + credential `Account`, set `Student.userId`, and
   * send a passwordless magic link. History/grades/attendance are preserved
   * because only the missing `userId` link is added (Phase 2.6 / task 31).
   */
  async attachUser(id: string, input: { email: string; firstName?: string; lastName?: string }) {
    await this.assertInCallerOrganization(id);
    const names = pickFields(input, ['email', 'firstName', 'lastName']);
    const email = typeof names.email === 'string' ? names.email.toLowerCase().trim() : '';
    if (!email) {
      throw new ConflictException('El correo es obligatorio para crear el acceso');
    }

    const student = await this.prisma.student.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        userId: true,
        firstName: true,
        fatherName: true,
        organizationId: true,
        classGroupId: true,
      },
    });

    // BR .3: PK students have no login of their own.
    await this.assertNotPk(student.classGroupId);

    if (student.userId) {
      throw new ConflictException('El estudiante ya tiene una cuenta de acceso');
    }

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) throw emailUnavailable();

    const role = await this.prisma.role.findFirstOrThrow({
      where: { organizationId: null, name: 'STUDENT' },
    });

    // High-entropy placeholder; the student sets their own password (or keeps
    // using magic links) — this secret is never usable directly.
    const hashedPassword = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          firstName: input.firstName ?? student.firstName,
          lastName: input.lastName ?? student.fatherName,
          name: `${input.firstName ?? student.firstName} ${input.lastName ?? student.fatherName}`,
          email,
          color: this.getRandomPastelColor(),
          password: hashedPassword,
          organizationId: student.organizationId,
          roleId: role.id,
          emailVerified: false,
          onboardingStep: OnboardingStep.COMPLETED,
        },
      }).catch(rethrowEmailTaken);

      await tx.account.create({
        data: {
          id: randomUUID(),
          accountId: user.id,
          providerId: 'credential',
          userId: user.id,
          password: hashedPassword,
        },
      });

      return tx.student.update({
        where: { id: student.id },
        data: { userId: user.id },
        include: { classGroup: true, user: true, parents: true },
      });
    });

    // Send a passwordless login link so the upgraded student can access without
    // a shared password. Failure to email does not roll back the account.
    try {
      await this.authService.requestMagicLink(email);
    } catch (error) {
      this.logger.warn(`Failed to send magic link to attached student ${student.id}: ${errorSummary(error)}`);
    }

    return updated;
  }

  async remove(id: string) {
    await this.assertInCallerOrganization(id);
    return this.prisma.student.delete({ where: { id } });
  }
}
