import type { AuthUserContext } from '@/auth';
import type { Prisma } from '@generated/prisma';
import { ForbiddenException, Inject, Injectable, Logger, NotFoundException, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { recordProfileReads } from '../profile-access/profile-access-log';
import {
  assertValidPlanUpload,
  HEALTH_DENIED,
  healthPlanPrefix,
  healthRecord,
  normalizeHealth,
  PLAN_MISSING,
  planMimeType,
} from './student-health';
import { StudentHealthStorage } from './student-health-storage';
import { StudentAccess, StudentsService } from './students.service';

/** What the record endpoints read and return of a health row, in list order. */
const HEALTH_SELECT = {
  id: true,
  bloodType: true,
  medications: true,
  emergencyPlanKey: true,
  emergencyPlanName: true,
  emergencyPlanMime: true,
  items: {
    select: { id: true, kind: true, name: true, severity: true, showInClassroom: true },
    orderBy: { position: 'asc' },
  },
} as const;

/**
 * The structured health record (PPL-002 FR .11, BR .7). Reading the full record is for who PPL-001 gives
 * full health access (admin, guardian, `VIEW_STUDENT_HEALTH`); only admins and `VIEW_STUDENT_HEALTH`
 * holders write it (guardians request changes in S07). The emergency plan is a private object served by
 * a short-lived URL to every `full` or `alerts` viewer except the student.
 */
@Injectable({ scope: Scope.REQUEST })
export class StudentHealthService {
  private readonly logger = new Logger(StudentHealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly students: StudentsService,
    private readonly storage: StudentHealthStorage,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get user(): AuthUserContext | undefined {
    return (this.request as { user?: AuthUserContext } | undefined)?.user;
  }

  /** The caller's access; 403 unless the row reads the full record. */
  private async readAccess(id: string): Promise<StudentAccess> {
    const access = await this.students.resolveAccess(id);
    if (access.sections.health !== 'full') throw new ForbiddenException(HEALTH_DENIED);
    return access;
  }

  /** Admins and `VIEW_STUDENT_HEALTH` holders of the student's organization write; guardians and the student never. */
  async writeAccess(id: string): Promise<{ access: StudentAccess; organizationId: string }> {
    const access = await this.readAccess(id);
    if (access.row === 'guardian' || access.row === 'self') throw new ForbiddenException(HEALTH_DENIED);
    const student = await this.prisma.student.findUnique({ where: { id }, select: { organizationId: true } });
    if (!student || student.organizationId !== this.user?.organizationId) throw new ForbiddenException(HEALTH_DENIED);
    return { access, organizationId: student.organizationId };
  }

  private async logRead(id: string, organizationId: string, row: StudentAccess['row']): Promise<void> {
    // The family reading their own record is not logged (PPL-001 FR .6).
    if (row === 'guardian' || row === 'self' || !this.user?.userId) return;
    await recordProfileReads(this.prisma, this.logger, {
      organizationId,
      subjectType: 'STUDENT',
      subjectId: id,
      actorId: this.user.userId,
      sections: ['health'],
    });
  }

  async get(id: string) {
    const { row } = await this.readAccess(id);
    const student = await this.prisma.student.findUnique({ where: { id }, select: { organizationId: true } });
    const raw = await this.prisma.studentHealth.findUnique({ where: { studentId: id }, select: HEALTH_SELECT });
    if (student) await this.logRead(id, student.organizationId, row);
    return healthRecord(raw as never);
  }

  /**
   * Replaces the record and its whole item list in one transaction, so a failure leaves the old record.
   * A replaced or removed plan is deleted from storage once the record is saved. `outer` joins an open transaction
   * (applying a change request, which never carries a plan, PPL-002 FR .13).
   */
  async replace(id: string, input: unknown, outer?: Prisma.TransactionClient) {
    const { organizationId } = await this.writeAccess(id);
    const db = outer ?? this.prisma;
    const data = normalizeHealth(input, healthPlanPrefix(organizationId, id));
    const previous = await db.studentHealth.findUnique({ where: { studentId: id }, select: { emergencyPlanKey: true } });
    const planColumns =
      data.plan === undefined
        ? {}
        : data.plan === null
          ? { emergencyPlanKey: null, emergencyPlanName: null, emergencyPlanMime: null }
          : { emergencyPlanKey: data.plan.storageKey, emergencyPlanName: data.plan.name, emergencyPlanMime: planMimeType(data.plan.storageKey) };
    const run = <T>(work: (tx: Prisma.TransactionClient) => Promise<T>) => (outer ? work(outer) : this.prisma.$transaction(work));
    const saved = await run(async (tx) => {
      const columns = { bloodType: data.bloodType, medications: data.medications, ...planColumns };
      const health = await tx.studentHealth.upsert({
        where: { studentId: id },
        create: { studentId: id, ...columns },
        update: columns,
        select: { id: true },
      });
      await tx.studentHealthItem.deleteMany({ where: { healthId: health.id } });
      await tx.studentHealthItem.createMany({ data: data.items.map((item) => ({ ...item, healthId: health.id })) });
      return tx.studentHealth.findUniqueOrThrow({ where: { id: health.id }, select: HEALTH_SELECT });
    });
    if (previous?.emergencyPlanKey && previous.emergencyPlanKey !== saved.emergencyPlanKey) {
      await this.storage.remove(previous.emergencyPlanKey);
    }
    return healthRecord(saved as never);
  }

  /** A presigned upload for a plan (PDF, JPG or PNG, at most 10 MB); the form saves its key with the record. */
  async createPlanUploadUrl(id: string, mimeType: string, size: number) {
    const { organizationId } = await this.writeAccess(id);
    assertValidPlanUpload(mimeType, size);
    return this.storage.createUploadUrl(healthPlanPrefix(organizationId, id), mimeType, size);
  }

  /** The plan's short-lived URL for `full` and `alerts` rows except the student (*decided 2026-12-07*). */
  async planUrl(id: string) {
    const { row, sections } = await this.students.resolveAccess(id);
    if (row === 'self' || (sections.health !== 'full' && sections.health !== 'alerts')) throw new ForbiddenException(HEALTH_DENIED);
    const student = await this.prisma.student.findUnique({
      where: { id },
      select: {
        organizationId: true,
        health: { select: { emergencyPlanKey: true, emergencyPlanName: true, emergencyPlanMime: true } },
      },
    });
    const plan = student?.health;
    if (!student || !plan?.emergencyPlanKey) throw new NotFoundException(PLAN_MISSING);
    const url = await this.storage.url(plan.emergencyPlanKey);
    await this.logRead(id, student.organizationId, row);
    return {
      url,
      name: plan.emergencyPlanName ?? 'Plan de emergencia',
      mimeType: plan.emergencyPlanMime || planMimeType(plan.emergencyPlanKey),
    };
  }
}
