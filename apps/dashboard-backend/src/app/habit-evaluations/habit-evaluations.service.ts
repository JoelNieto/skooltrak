import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Scope,
} from '@nestjs/common';
import type { AuthUserContext } from '@/auth';
import { fieldInvalid, requireText } from '@/auth/pick-fields';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { assertHabitMetricForSchool } from '../habit-metrics/school-habit-metrics';
import { assertPeriodForSchool } from '../periods/school-periods';
import { requireOrganization } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { SaveHabitEvaluationInput } from './dto/save-habit-evaluation.input';

export const GROUP_DENIED = 'El grupo no pertenece a tu organización';

@Injectable({ scope: Scope.REQUEST })
export class HabitEvaluationsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request
  ) {}

  private async validateTeacherAccess(classGroupId: string) {
    const req = this.request;
    const { userId, role } = req.user as { userId: string; role: string };

    const classGroup = await this.prisma.classGroup.findUnique({
      where: { id: requireText(classGroupId, 'classGroupId') },
      include: { teacher: true },
    });

    if (!classGroup) {
      throw new NotFoundException('Class group not found');
    }
    if (classGroup.organizationId !== requireOrganization(req.user as AuthUserContext)) {
      throw new ForbiddenException(GROUP_DENIED);
    }

    // Allow admins
    if (role === 'ADMIN') return;

    // Check if user is the teacher of this class group

    if (classGroup.teacher?.userId !== userId) {
      throw new ForbiddenException(
        'You do not have permission to manage habit evaluations for this group'
      );
    }
  }

  /** 404 unless every evaluated student is of the group's organization. */
  private async assertStudentsInOrganization(evaluations: unknown, organizationId: string): Promise<void> {
    if (!Array.isArray(evaluations)) throw new BadRequestException(fieldInvalid('studentEvaluations'));
    const ids = [...new Set(evaluations.map((e) => requireText(e?.studentId, 'studentId')))];
    if (!ids.length) return;
    const found = await this.prisma.student.count({ where: { id: { in: ids }, organizationId } });
    if (found !== ids.length) throw new NotFoundException('Estudiante no encontrado');
  }

  async save(input: SaveHabitEvaluationInput) {
    const req = this.request;
    const { userId } = req.user as { userId: string };

    await this.validateTeacherAccess(input.classGroupId);

    // Get teacher ID from user
    const teacher = await this.prisma.teacher.findUnique({
      where: { userId },
    });

    if (!teacher) {
      throw new NotFoundException('Teacher not found for this user');
    }

    // Get organization from class group
    const classGroup = await this.prisma.classGroup.findUnique({
      where: { id: input.classGroupId },
      select: { organizationId: true, schoolId: true },
    });

    if (!classGroup) {
      throw new NotFoundException('Class group not found');
    }
    await assertPeriodForSchool(this.prisma, input.periodId, classGroup.schoolId);
    await assertHabitMetricForSchool(this.prisma, input.habitMetricId, classGroup.schoolId);
    await this.assertStudentsInOrganization(input.studentEvaluations, classGroup.organizationId);

    // Check if evaluation already exists
    const existingEvaluation = await this.prisma.habitEvaluation.findUnique({
      where: {
        habitMetricId_classGroupId_periodId: {
          habitMetricId: input.habitMetricId,
          classGroupId: input.classGroupId,
          periodId: input.periodId,
        },
      },
      include: { studentEvaluations: true },
    });

    if (existingEvaluation) {
      // Update existing evaluation
      return this.prisma.habitEvaluation.update({
        where: { id: existingEvaluation.id },
        data: {
          published: input.published ?? existingEvaluation.published,
          studentEvaluations: {
            deleteMany: {},
            create: input.studentEvaluations.map((se) => ({
              studentId: se.studentId,
              value: se.value,
              comments: se.comments,
            })),
          },
        },
        include: {
          studentEvaluations: {
            include: { student: true },
            orderBy: { student: { firstName: 'asc' } },
          },
        },
      });
    }

    // Create new evaluation
    return this.prisma.habitEvaluation.create({
      data: {
        habitMetricId: input.habitMetricId,
        classGroupId: input.classGroupId,
        periodId: input.periodId,
        teacherId: teacher.id,
        organizationId: classGroup.organizationId,
        published: input.published ?? false,
        studentEvaluations: {
          create: input.studentEvaluations.map((se) => ({
            studentId: se.studentId,
            value: se.value,
            comments: se.comments,
          })),
        },
      },
      include: {
        studentEvaluations: {
          include: { student: true },
          orderBy: { student: { firstName: 'asc' } },
        },
      },
    });
  }

  async findByGroup(classGroupId: string, periodId: string) {
    const req = this.request;
    const { userId, role } = req.user as { userId: string; role: string };

    await this.validateTeacherAccess(classGroupId);

    return this.prisma.habitEvaluation.findMany({
      where: { classGroupId, periodId },
      include: {
        habitMetric: true,
        studentEvaluations: {
          include: { student: true },
          orderBy: { student: { firstName: 'asc' } },
        },
      },
      orderBy: { habitMetric: { order: 'asc' } },
    });
  }

  async findOne(id: string) {
    const evaluation = await this.prisma.habitEvaluation.findUnique({
      where: { id },
      include: {
        habitMetric: true,
        classGroup: true,
        period: true,
        studentEvaluations: {
          include: { student: true },
          orderBy: { student: { firstName: 'asc' } },
        },
      },
    });

    if (!evaluation) {
      throw new NotFoundException('Habit evaluation not found');
    }

    await this.validateTeacherAccess(evaluation.classGroupId);

    return evaluation;
  }
}
