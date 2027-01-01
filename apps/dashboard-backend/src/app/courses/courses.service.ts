import { Prisma } from '@generated/prisma';

import { CourseListQueryDto, PaginatedResponseDto } from '@/api-contracts';
import type { AuthUserContext } from '@/auth';
import { apiError, errorText } from '@/auth/errors';
import { resolveCourseColor } from '@/shared';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { ACTIVE_ENROLLMENT, enrolledCourses, enrollPlanStudents, resyncCoursePlan } from './course-roster';
import { areaFacets, OTHER_AREA_KEY } from './course-facets';
import { CourseFacets } from './entities/course-facets.entity';
import { DEFAULT_BUCKETS } from './default-buckets.constants';

import { CreateCourseInput } from './dto/create-course.input';
import { UpdateCourseInput } from './dto/update-course.input';
import { PLAN_METRIC_INCLUDE, withEffectiveMetric } from '../study-plans/plan-settings';
import { uniqueCourseCode } from './course-code';
import { listOrderBy, ListSorts } from '../list-order';
import { pickFields, requireText } from '@/auth/pick-fields';
import { assertNoQuizAttempts } from '../quizzes/quiz-delete-guard';

/** `teacherId` value of the course filters that means "courses without a teacher" (ACA-002 BR .5). */
export const NO_TEACHER = 'none';
export const COURSE_DENIED = errorText('courses.denied');
export const STUDY_PLAN_NOT_FOUND = errorText('courses.studyPlanNotFound');
export const SUBJECT_NOT_FOUND = errorText('courses.subjectNotFound');
export const TEACHER_NOT_FOUND = errorText('courses.teacherNotFound');

/**
 * Adds the color to show (ACA-001 BR .11): the course's own, or one derived from its id.
 * `colorIsDefault` tells the course form whether a color was actually chosen.
 */
export function withResolvedColor<T extends { id: string; color?: string | null }>(course: T) {
  return { ...course, color: resolveCourseColor(course.id, course.color), colorIsDefault: !course.color };
}

/**
 * Every course read and write is limited to the caller's organization. A course, study plan,
 * subject or teacher of another organization is treated as if it did not exist.
 */
/** The columns the list sorts by (the table's uiSortHeader keys). */
const COURSE_SORTS = {
  name: (d) => ({ name: d }),
  shortName: (d) => ({ shortName: d }),
  code: (d) => ({ code: d }),
  subject: (d) => ({ subject: { name: d } }),
  studyPlan: (d) => ({ studyPlan: { name: d } }),
  teacher: (d) => [{ teacher: { firstName: d } }, { teacher: { fatherName: d } }],
  // Prisma's relation-count order can't filter, so this counts every enrollment row, excluded ones
  // included, while the shown `studentCount` skips them (ACA-002 BR .8). Exclusions are rare exemptions.
  students: (d) => ({ enrollments: { _count: d } }),
} satisfies ListSorts<Prisma.CourseOrderByWithRelationInput>;

/**
 * ACA-002 BR .7 (mirrors BR-ACA-001.14): a real area matches the subject's area case-insensitively.
 * Prisma can't trim a column, so only the given value is trimmed; areas are saved trimmed (BR-ACA-001.14).
 * The "other" chip is a subject with no area, or an empty one (whitespace-only can't be matched either).
 */
function areaClause(area: string): Prisma.CourseWhereInput {
  if (area === OTHER_AREA_KEY) return { subject: { OR: [{ area: null }, { area: '' }] } };
  return { subject: { area: { equals: area.trim(), mode: 'insensitive' } } };
}

/** The columns of a course that creating or updating one takes from a request. */
const COURSE_FIELDS = ['name', 'code', 'shortName', 'color', 'subjectId', 'studyPlanId', 'teacherId'] as const;

/** ACA-002 BR .5, .8, .9: the setup gaps of the "Necesitan atención" chips. */
const NEEDS_CLAUSES = {
  'no-teacher': { teacherId: null },
  'no-students': { enrollments: { none: ACTIVE_ENROLLMENT } },
  'no-schedule': { weeklySchedules: { none: {} } },
} satisfies Record<NonNullable<CourseListQueryDto['needs']>, Prisma.CourseWhereInput>;

@Injectable({ scope: Scope.REQUEST })
export class CoursesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  /** The caller's organization; refuses callers without one. */
  /** BR-ACA-001.4: a `schoolId` given to the course lists must belong to the caller's organization. */
  private async assertSchoolInOrganization(schoolId: string | undefined, organizationId: string): Promise<void> {
    if (!schoolId) return;
    const found = await this.prisma.school.count({ where: { id: schoolId, organizationId } });
    if (!found) throw new ForbiddenException(apiError('access.schoolDenied'));
  }

  private organizationId(): string {
    const user = this.request.user as AuthUserContext | undefined;
    if (!user?.organizationId) throw new ForbiddenException(apiError('courses.denied'));
    return user.organizationId;
  }

  /** Throws 403 unless the course exists in the caller's organization. */
  private async assertInOrganization(id: string, organizationId: string) {
    const course = await this.prisma.course.findFirst({
      where: { id, organizationId },
      select: { id: true, studyPlanId: true },
    });
    if (!course) throw new ForbiddenException(apiError('courses.denied'));
    return course;
  }

  /** Loads a study plan of the caller's organization, or throws 409 as if it did not exist. */
  private async studyPlanInOrganization(studyPlanId: string | undefined, organizationId: string) {
    const studyPlan = studyPlanId
      ? await this.prisma.studyPlan.findFirst({
          where: { id: studyPlanId, school: { organizationId } },
          include: { school: true },
        })
      : null;
    if (!studyPlan) throw new ConflictException(apiError('courses.studyPlanNotFound'));
    return studyPlan;
  }

  private async subjectInOrganization(subjectId: string | undefined, organizationId: string) {
    const subject = subjectId
      ? await this.prisma.subject.findFirst({ where: { id: subjectId, organizationId } })
      : null;
    if (!subject) throw new BadRequestException(apiError('courses.subjectNotFound'));
    return subject;
  }

  private async assertTeacherInOrganization(teacherId: string, organizationId: string): Promise<void> {
    const teacher = await this.prisma.teacher.findFirst({
      where: { id: teacherId, organizationId },
      select: { id: true },
    });
    if (!teacher) throw new BadRequestException(apiError('courses.teacherNotFound'));
  }

  private generateUniqueCode(schoolId: string, baseName: string): Promise<string> {
    return uniqueCourseCode(this.prisma, schoolId, baseName);
  }

  async create(body: CreateCourseInput) {
    // The school and organization come from the study plan; the cover and icon have their own routes.
    const createCourseInput = pickFields(body, COURSE_FIELDS);
    const callerOrganizationId = this.organizationId();
    const studyPlan = await this.studyPlanInOrganization(createCourseInput.studyPlanId, callerOrganizationId);
    const subject = await this.subjectInOrganization(createCourseInput.subjectId, callerOrganizationId);
    if (createCourseInput.teacherId) {
      await this.assertTeacherInOrganization(createCourseInput.teacherId, callerOrganizationId);
    }

    // Derive school/org from the chosen study plan to avoid saving the
    // course under the wrong school when the client context is stale.
    const schoolId = studyPlan.schoolId;
    const organizationId = studyPlan.school.organizationId;

    // Use provided code or generate a unique one from subject name
    const code = createCourseInput.code
      ? createCourseInput.code
      : await this.generateUniqueCode(schoolId, subject.name);

    let course;
    try {
      course = await this.prisma.course.create({
        data: {
          ...createCourseInput,
          organizationId,
          schoolId,
          shortName: createCourseInput.shortName
            ? `${createCourseInput.shortName}`
            : `${subject?.code} - ${studyPlan?.shortName}`,
          name: createCourseInput.name ? `${createCourseInput.name}` : `${subject?.name} - ${studyPlan?.name}`,
          code,
          gradeBuckets: {
            createMany: {
              data: DEFAULT_BUCKETS.map((bucket) => ({
                name: bucket.name,
                weight: bucket.weighting,
              })),
            },
          },
        },
        include: { school: true, subject: true, studyPlan: true },
      });
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && (error as { code: string }).code === 'P2002') {
        throw new ConflictException(
          apiError('courses.duplicate', { subject: subject?.name ?? '', plan: studyPlan?.name ?? '' }),
        );
      }
      throw error;
    }

    // Enroll the study plan's students in the new course (ACA-001 BR .15).
    await enrollPlanStudents(this.prisma, course);

    const created = await this.prisma.course.findUnique({
      where: { id: course.id },
      include: {
        school: true,
        subject: true,
        studyPlan: { include: PLAN_METRIC_INCLUDE },
      },
    });
    return created && { ...created, studyPlan: withEffectiveMetric(created.studyPlan) };
  }

  /** Students see their enrolled courses and parents their children's; other roles are not narrowed (undefined). */
  private familyScope(role: string | undefined, userId: string): Prisma.CourseWhereInput | undefined {
    if (role === 'STUDENT') return enrolledCourses({ userId });
    if (role === 'PARENT') return enrolledCourses({ parents: { some: { userId } } });
    return undefined;
  }

  /** The family scope of the caller for the by-* lists. */
  private callerFamilyScope(): Prisma.CourseWhereInput {
    const { role, userId } = this.request.user as AuthUserContext;
    return this.familyScope(role, userId) ?? {};
  }

  /** Narrows the course lists by role: students and parents see their (children's) enrolled courses, teachers their own. */
  private roleScope(role: string | undefined, userId: string): Prisma.CourseWhereInput {
    const family = this.familyScope(role, userId);
    if (family) return family;
    if (role === 'TEACHER') return { teacher: { user: { id: userId } } };
    return {};
  }

  /**
   * The where shared by the list and its count (ACA-002): organization, school, search, then the
   * filters ANDed, and the caller's role scope last so a filter can't widen it (BR .2). An id of
   * another organization matches nothing because the organization is always in the where (BR .3).
   * `except` leaves one filter group out, for the facets that count without their own group (BR .10).
   * The filters live inside `AND`, so they can never overwrite a key of the role scope.
   */
  private listWhere(
    query: CourseListQueryDto,
    organizationId: string,
    except?: 'area' | 'needs',
  ): Prisma.CourseWhereInput {
    const { role, userId } = this.request.user as AuthUserContext;
    const { schoolId, search, studyPlanId, degreeId, subjectId, teacherId, area, needs } = query;
    const filters: Prisma.CourseWhereInput[] = [];
    if (studyPlanId) filters.push({ studyPlanId });
    if (degreeId) filters.push({ studyPlan: { degreeId } });
    if (subjectId) filters.push({ subjectId });
    if (teacherId) filters.push({ teacherId: teacherId === NO_TEACHER ? null : teacherId });
    if (area && except !== 'area') filters.push(areaClause(area));
    if (needs && except !== 'needs') filters.push(NEEDS_CLAUSES[needs]);
    return {
      organizationId,
      schoolId,
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { shortName: { contains: search, mode: 'insensitive' } },
      ],
      ...(filters.length ? { AND: filters } : {}),
      ...this.roleScope(role, userId),
    };
  }

  async findAll(fetchDataInput: CourseListQueryDto) {
    const organizationId = this.organizationId();
    await this.assertSchoolInOrganization(fetchDataInput.schoolId, organizationId);
    const { skip, pageSize, page, orderBy, orderDirection } = fetchDataInput;
    const where = this.listWhere(fetchDataInput, organizationId);

    const [data, total] = await this.prisma.$transaction([
      this.prisma.course.findMany({
        where,
        skip,
        take: pageSize,
        include: {
          school: {
            select: { id: true, name: true },
          },
          // FR-ACA-001.9: staff cards show the subject's area chip (BR .14).
          subject: { select: { id: true, name: true, icon: true, area: true } },
          studyPlan: { select: { id: true, name: true, shortName: true } },
          // FR-ACA-002.8: the active enrollments (BR .8).
          _count: { select: { enrollments: { where: ACTIVE_ENROLLMENT } } },
          teacher: {
            select: {
              id: true,
              firstName: true,
              fatherName: true,
              middleName: true,
              motherName: true,
              user: { select: { id: true, color: true, image: true, email: true } },
            },
          },
        },
        orderBy: listOrderBy<Prisma.CourseOrderByWithRelationInput>({ orderBy, orderDirection }, COURSE_SORTS, {
          orderBy: 'name',
          orderDirection: 'asc',
        }),
      }),
      this.prisma.course.count({ where }),
    ]);
    const rows = data.map(({ _count, ...course }) => ({ ...course, studentCount: _count.enrollments }));
    return new PaginatedResponseDto(rows.map(withResolvedColor), total, page, pageSize);
  }

  /**
   * FR-ACA-002.5–.7: the area chips and the "Necesitan atención" counts. Each group is counted with
   * every other filter and the search, but without its own group (BR .10), inside the role scope.
   */
  async facets(query: CourseListQueryDto): Promise<CourseFacets> {
    const organizationId = this.organizationId();
    await this.assertSchoolInOrganization(query.schoolId, organizationId);
    const withNeed = (need: keyof typeof NEEDS_CLAUSES): Prisma.CourseWhereInput => ({
      AND: [this.listWhere(query, organizationId, 'needs'), NEEDS_CLAUSES[need]],
    });
    const [subjects, noTeacher, noStudents, noSchedule] = await this.prisma.$transaction([
      this.prisma.course.findMany({
        where: this.listWhere(query, organizationId, 'area'),
        select: { subject: { select: { area: true } } },
      }),
      this.prisma.course.count({ where: withNeed('no-teacher') }),
      this.prisma.course.count({ where: withNeed('no-students') }),
      this.prisma.course.count({ where: withNeed('no-schedule') }),
    ]);
    return { areas: areaFacets(subjects.map((c) => c.subject.area)), needs: { noTeacher, noStudents, noSchedule } };
  }

  async count(fetchDataInput: CourseListQueryDto) {
    const organizationId = this.organizationId();
    await this.assertSchoolInOrganization(fetchDataInput.schoolId, organizationId);
    return this.prisma.course.count({ where: this.listWhere(fetchDataInput, organizationId) });
  }

  findManyBySchoolId(schoolId: string) {
    return this.prisma.course.findMany({
      where: { schoolId, organizationId: this.organizationId(), ...this.callerFamilyScope() },
      include: {
        school: true,
        subject: true,
        studyPlan: { include: { degree: true } },
      },
    });
  }

  findManyBySubjectId(subjectId: string) {
    return this.prisma.course.findMany({
      where: { subjectId, organizationId: this.organizationId(), ...this.callerFamilyScope() },
      include: {
        school: true,
        subject: true,
        studyPlan: { include: { degree: true } },
      },
    });
  }

  findManyByStudyPlanId(studyPlanId: string) {
    return this.prisma.course.findMany({
      where: { studyPlanId, organizationId: this.organizationId(), ...this.callerFamilyScope() },
      include: {
        school: true,
        subject: true,
        studyPlan: { include: { degree: true } },
      },
    });
  }

  // Grades are not included: they are read through the grade endpoints, which apply
  // GradeAccessService (published-only and per-student rules).
  async findOne(id: string) {
    const course = await this.prisma.course.findFirst({
      where: { id, organizationId: this.organizationId() },
      include: {
        school: true,
        subject: true,
        teacher: { include: { user: true } },
        studyPlan: { include: PLAN_METRIC_INCLUDE },
      },
    });
    if (!course) throw new ForbiddenException(apiError('courses.denied'));
    return withResolvedColor({ ...course, studyPlan: withEffectiveMetric(course.studyPlan) });
  }

  async findManyByGroupId(groupId: string) {
    const organizationId = this.organizationId();
    const group = await this.prisma.classGroup.findFirst({
      where: { id: groupId, organizationId },
      select: { studyPlanId: true },
    });
    if (!group) return [];
    const courses = await this.prisma.course.findMany({
      where: { studyPlanId: group.studyPlanId, organizationId, ...this.callerFamilyScope() },
      orderBy: { name: 'asc' },
      include: {
        school: true,
        subject: true,
        teacher: { include: { user: true } },
        studyPlan: { include: PLAN_METRIC_INCLUDE },
      },
    });
    return courses.map((c) => ({ ...c, studyPlan: withEffectiveMetric(c.studyPlan) }));
  }

  async update(id: string, updateCourseInput: UpdateCourseInput) {
    const organizationId = this.organizationId();
    const current = await this.assertInOrganization(requireText(id, 'id'), organizationId);
    const data = this.toCourseUpdateData(updateCourseInput);
    // A course never leaves its organization; its school follows its study plan.
    if (updateCourseInput.studyPlanId !== undefined) {
      const studyPlan = await this.studyPlanInOrganization(updateCourseInput.studyPlanId, organizationId);
      data.schoolId = studyPlan.schoolId;
    }
    if (updateCourseInput.subjectId !== undefined) {
      await this.subjectInOrganization(updateCourseInput.subjectId, organizationId);
    }
    if (updateCourseInput.teacherId) {
      await this.assertTeacherInOrganization(updateCourseInput.teacherId, organizationId);
    }
    // A new study plan re-syncs the course's plan enrollments in the same transaction (decided 2026-11-20).
    const planChanged =
      updateCourseInput.studyPlanId !== undefined && updateCourseInput.studyPlanId !== current.studyPlanId;
    return this.prisma.$transaction(async (tx) => {
      const course = await tx.course.update({
        where: { id },
        data,
        include: { school: true, subject: true, studyPlan: true },
      });
      if (planChanged) await resyncCoursePlan(tx, course);
      return course;
    });
  }

  private toCourseUpdateData(input: UpdateCourseInput): Prisma.CourseUncheckedUpdateInput {
    return pickFields(input, COURSE_FIELDS) as Prisma.CourseUncheckedUpdateInput;
  }

  async remove(id: string) {
    await this.assertInOrganization(id, this.organizationId());
    await assertNoQuizAttempts(this.prisma, 'course', id);
    return this.prisma.course.delete({ where: { id } });
  }
}
