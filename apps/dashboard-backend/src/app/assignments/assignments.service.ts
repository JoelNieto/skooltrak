import { Prisma } from '@generated/prisma';
import { Injectable, BadRequestException } from '@nestjs/common';
import { AssignmentChannelsService } from '../communication/assignment-channels.service';
import { PrismaService } from '../prisma.service';
import { keyPrefix, nextAssignmentKey } from './assignment-key';
import { AssignmentDateInput, CreateAssignmentInput } from './dto/create-assignment.input';
import { UpdateAssignmentInput } from './dto/update-assignment.input';
import { fieldInvalid, pickFields, requireText } from '@/auth/pick-fields';

/** The columns of an assignment a request may set; its course and school are fixed when it is created. */
const ASSIGNMENT_FIELDS = ['title', 'details', 'type', 'date', 'requireSubmission', 'teacherId'] as const;

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: AssignmentChannelsService,
  ) {}

  /** `schoolId` comes from the course, never from the caller. */
  async create(createAssignmentInput: CreateAssignmentInput, schoolId: string) {
    const assignmentData = pickFields(createAssignmentInput, [...ASSIGNMENT_FIELDS, 'courseId'], ['date']);
    const groupDates = pickGroupDates(createAssignmentInput.groupDates);
    // ACA-003 BR .2: the key is numbered and the assignment inserted in one transaction.
    const assignment = await this.prisma.$transaction(async (tx) => {
      const course = await tx.course.findUnique({ where: { id: assignmentData.courseId }, select: { code: true } });
      const { key, keyNumber } = await nextAssignmentKey(tx, schoolId, keyPrefix(course?.code ?? ''));
      return tx.assignment.create({
        data: {
          ...assignmentData,
          key,
          keyNumber,
          schoolId,
          dates: groupDates?.length
            ? {
                create: groupDates,
              }
            : undefined,
        },
        include: { course: true, teacher: true, dates: { include: { classGroup: true } } },
      });
    });
    // COM-003 FR .17: its Q&A channel, with the pinned opening post.
    await this.channels.ensureFor(assignment.id);

    return assignment;
  }

  /**
   * `search` (ACA-003 FR .4): the key starts with it or the title contains it, case-insensitively.
   * A leading `#` is ignored, as in the composers.
   */
  findAll(organizationId: string, search?: string) {
    const term = (search ?? '').trim().replace(/^#+/, '');
    return this.prisma.assignment.findMany({
      where: {
        course: { organizationId },
        ...(term
          ? {
              OR: [
                { key: { startsWith: term, mode: 'insensitive' } },
                { title: { contains: term, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { course: true, teacher: true, dates: { include: { classGroup: true } } },
    });
  }

  /** `classGroupIds`: only assignments dated for these groups; undefined means all. */
  findAssignmentBySchoolId(schoolId: string, startDate: Date, endDate: Date, classGroupIds?: string[]) {
    return this.prisma.assignment.findMany({
      where: { schoolId, date: { gte: startDate, lte: endDate }, ...datedFor(classGroupIds) },
      include: {
        course: { include: { subject: true, studyPlan: true } },
        teacher: true,
        dates: { include: { classGroup: true } },
      },
      orderBy: { date: 'asc' },
    });
  }

  findAssignmentByCourseId(courseId: string, startDate: Date, endDate: Date, classGroupIds?: string[]) {
    return this.prisma.assignment.findMany({
      where: { courseId, date: { gte: startDate, lte: endDate }, ...datedFor(classGroupIds) },
      include: { course: true, teacher: true, dates: { where: inGroups(classGroupIds), include: { classGroup: true } } },
      orderBy: { date: 'asc' },
    });
  }

  /**
   * Find assignment dates by school ID for calendar display.
   * `classGroupIds`: only these groups' dates (students, parents, or a chosen group); undefined
   * means every group (teachers, admins).
   */
  findAssignmentDatesBySchoolId(schoolId: string, startDate: Date, endDate: Date, classGroupIds?: string[]) {
    return this.prisma.assignmentDate.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        assignment: { schoolId },
        ...inGroups(classGroupIds),
      },
      include: {
        classGroup: true,
        assignment: {
          include: { course: true, teacher: true },
        },
      },
      orderBy: { date: 'asc' },
    });
  }

  /**
   * Find assignment dates by course ID for calendar display.
   * `classGroupIds`: as for the school calendar.
   */
  findAssignmentDatesByCourseId(courseId: string, startDate: Date, endDate: Date, classGroupIds?: string[]) {
    return this.prisma.assignmentDate.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        assignment: { courseId },
        ...inGroups(classGroupIds),
      },
      include: {
        classGroup: true,
        assignment: {
          include: { course: true, teacher: true },
        },
      },
      orderBy: { date: 'asc' },
    });
  }

  /** `classGroupIds`: keep only these groups' dates; undefined keeps every date. */
  findOne(id: string, classGroupIds?: string[]) {
    return this.prisma.assignment.findUnique({
      where: { id },
      include: {
        course: true,
        teacher: true,
        dates: { where: inGroups(classGroupIds), include: { classGroup: true }, orderBy: { date: 'asc' } },
        // COM-003 FR .17: the detail page links to its Q&A channel.
        channel: { select: { id: true, closesAt: true, archivedAt: true } },
      },
    });
  }

  async update(id: string, updateAssignmentInput: UpdateAssignmentInput) {
    // The course and school never change (the caller's access was checked against them), nor does the key (ACA-003 BR .3).
    const groupDates = pickGroupDates(updateAssignmentInput.groupDates);
    const updateData: Record<string, unknown> = pickFields(updateAssignmentInput, ASSIGNMENT_FIELDS, ['date']);
    if (groupDates?.length) {
      (updateData as { dates?: { create: unknown[] } }).dates = { create: groupDates };
    }
    const assignment = await this.prisma.assignment.update({
      where: { id: requireText(id, 'id') },
      data: updateData as never,
      include: { course: true, teacher: true, dates: { include: { classGroup: true } } },
    });
    // COM-003 FR .18: new dates move when its Q&A channel closes.
    if (groupDates?.length) await this.channels.syncCloseTime(id);

    return assignment;
  }

  remove(id: string) {
    return this.prisma.assignment.delete({ where: { id } });
  }
}

/** The dates per group, each with only its date and group. */
function pickGroupDates(groupDates: AssignmentDateInput[] | undefined) {
  if (groupDates === undefined || groupDates === null) return undefined;
  if (!Array.isArray(groupDates)) throw new BadRequestException(fieldInvalid('groupDates'));
  return groupDates.map((entry) => {
    const picked = pickFields(entry, ['date', 'classGroupId'], ['date']);
    requireText(picked.classGroupId, 'classGroupId');
    return picked;
  });
}

function inGroups(classGroupIds?: string[]): Prisma.AssignmentDateWhereInput {
  return classGroupIds ? { classGroupId: { in: classGroupIds } } : {};
}

function datedFor(classGroupIds?: string[]): Prisma.AssignmentWhereInput {
  return classGroupIds ? { dates: { some: inGroups(classGroupIds) } } : {};
}
