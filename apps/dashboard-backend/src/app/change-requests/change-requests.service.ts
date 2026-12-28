import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import type { AuthUserContext } from '@/auth';
import { Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  Scope,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { HouseholdsService } from '../households/households.service';
import { notifyChangeRequestReceived } from '../notifications/change-request-notifications';
import { notifyChangeRequestReviewed } from '../notifications/parent-notifications';
import { PrismaService } from '../prisma.service';
import { StudentHealthService } from '../students/student-health.service';
import { STUDENT_DENIED, StudentsService } from '../students/students.service';
import {
  ChangeSection,
  ChangeValues,
  currentValues,
  differences,
  FIELDS,
  isAdminRole,
  isSection,
  NO_CHANGES,
  normalizeNote,
  normalizePayload,
  normalizeReason,
  reviewableSections,
  SECTION_INVALID,
  staleFields,
  toStudentUpdate,
} from './change-request-sections';
import {
  ApplyChangeRequestInput,
  ChangeRequestReviewItem,
  ChangeRequestStatus,
  ChangeRequestView,
  CreateChangeRequestInput,
  MyChangeRequestsView,
} from './change-request.inputs';
import { errorSummary } from '../error-summary';

export const REQUEST_DENIED = 'No tienes acceso a esta solicitud.';
export const REQUEST_REVIEWED = 'Esta solicitud ya fue revisada.';
export const REQUEST_STALE = 'Los datos cambiaron desde que se envió la solicitud. Revisa los valores y confirma para aplicarla.';
export const REQUEST_STATUS_INVALID = 'El estado no es válido.';
export const REQUEST_RACE = 'Ya hay una solicitud en curso. Inténtalo de nuevo.';

const STATUSES: Record<string, ChangeRequestStatus> = { open: 'OPEN', applied: 'APPLIED', rejected: 'REJECTED' };

const personName = (p: { firstName: string; fatherName: string }) => `${p.firstName} ${p.fatherName}`.trim();
const asValues = (json: unknown): ChangeValues => (json && typeof json === 'object' && !Array.isArray(json) ? (json as ChangeValues) : {});

/**
 * Guardian change requests and their review (PPL-002 FR .13, BR .6). A guardian asks to change one of four sections of
 * their child's record; a new request of the same guardian and section replaces the open one. Reviewers apply it through
 * the same code as a direct save (one transaction, the reviewer as actor) or reject it with a reason. Guardians never
 * write the record. Notification failures are logged, never thrown (PPL-001-S05).
 */
@Injectable({ scope: Scope.REQUEST })
export class ChangeRequestsService {
  private readonly logger = new Logger(ChangeRequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly students: StudentsService,
    private readonly households: HouseholdsService,
    private readonly health: StudentHealthService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get user(): AuthUserContext | undefined {
    return (this.request as { user?: AuthUserContext } | undefined)?.user;
  }

  // ── Guardian ─────────────────────────────────────────────────────────────

  /** The caller's parent link to the student; 403 for teachers, staff, the student and unlinked guardians. */
  private async assertGuardian(studentId: string): Promise<{ parentId: string; organizationId: string }> {
    const user = this.user;
    if (!user?.userId) throw new ForbiddenException(STUDENT_DENIED);
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: { organizationId: true, parents: { where: { userId: user.userId }, select: { id: true } } },
    });
    const parent = student?.parents?.[0];
    if (!student || !parent) throw new ForbiddenException(STUDENT_DENIED);
    return { parentId: parent.id, organizationId: student.organizationId };
  }

  /**
   * Stores the request: the validated proposed values, a snapshot of the current ones and the note. The guardian's
   * open request for the same section becomes `REPLACED` in the same transaction (a partial unique index also keeps
   * one `OPEN` per student, section and guardian).
   */
  async create(studentId: string, input: CreateChangeRequestInput): Promise<ChangeRequestView> {
    const { parentId, organizationId } = await this.assertGuardian(studentId);
    if (!isSection(input?.section)) throw new BadRequestException(SECTION_INVALID);
    const section = input.section;
    const note = normalizeNote(input.note);
    const current = await currentValues(this.prisma as never, section, studentId, FIELDS[section]);
    const payload = await normalizePayload(section, input.payload, current);
    const snapshot = Object.fromEntries(Object.keys(payload).map((field) => [field, current[field] ?? null]));
    if (!Object.keys(differences(snapshot, payload)).length) throw new BadRequestException(NO_CHANGES);

    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        await tx.studentChangeRequest.updateMany({
          where: { studentId, parentId, section, status: 'OPEN' },
          data: { status: 'REPLACED' },
        });
        return tx.studentChangeRequest.create({
          data: {
            organizationId,
            studentId,
            parentId,
            section,
            status: 'OPEN',
            payload: payload as Prisma.InputJsonValue,
            snapshot: snapshot as Prisma.InputJsonValue,
            note,
          },
        });
      });
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') throw new ConflictException(REQUEST_RACE);
      throw error;
    }
    await this.notifyReceived(created.id);
    return this.toView(created);
  }

  /** The caller's requests for the child, newest first, replaced ones included (their history). */
  async mine(studentId: string): Promise<MyChangeRequestsView> {
    const { parentId } = await this.assertGuardian(studentId);
    const rows = await this.prisma.studentChangeRequest.findMany({
      where: { studentId, parentId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { requests: rows.map((row) => this.toView(row)) };
  }

  private toView(row: {
    id: string;
    studentId: string;
    section: ChangeSection;
    status: ChangeRequestStatus;
    payload: unknown;
    note: string | null;
    reason: string | null;
    createdAt: Date;
    reviewedAt: Date | null;
  }): ChangeRequestView {
    return {
      id: row.id,
      studentId: row.studentId,
      section: row.section,
      status: row.status,
      payload: asValues(row.payload),
      note: row.note,
      reason: row.reason,
      createdAt: row.createdAt,
      reviewedAt: row.reviewedAt,
    };
  }

  // ── Review ───────────────────────────────────────────────────────────────

  /** The caller's organization and the sections they may review; 403 when they review none (guardians, teachers, students). */
  private reviewer(): { user: AuthUserContext & { organizationId: string }; sections: ChangeSection[] } {
    const user = this.user;
    const sections = reviewableSections(user);
    if (!user?.userId || !user.organizationId || !sections.length) throw new ForbiddenException(REQUEST_DENIED);
    return { user: user as AuthUserContext & { organizationId: string }, sections };
  }

  /** `GET /change-requests?status=open`: only the sections the caller may review, in their organization. */
  async list(query: FetchDataQueryDto, status = 'open') {
    const { user, sections } = this.reviewer();
    const wanted = STATUSES[status.toLowerCase()];
    if (!wanted) throw new BadRequestException(REQUEST_STATUS_INVALID);
    const where = { organizationId: user.organizationId, status: wanted, section: { in: sections } };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.studentChangeRequest.findMany({
        where,
        orderBy: { createdAt: wanted === 'OPEN' ? 'asc' : 'desc' },
        skip: query.skip,
        take: query.pageSize,
        include: {
          student: {
            select: {
              id: true,
              firstName: true,
              fatherName: true,
              household: { select: { name: true, students: { select: { id: true, firstName: true, fatherName: true }, orderBy: { firstName: 'asc' } } } },
            },
          },
          parent: { select: { id: true, firstName: true, fatherName: true } },
        },
      }),
      this.prisma.studentChangeRequest.count({ where }),
    ]);
    const data: ChangeRequestReviewItem[] = await Promise.all(
      rows.map(async (row) => {
        const snapshot = asValues(row.snapshot);
        const payload = asValues(row.payload);
        const current = await currentValues(this.prisma as never, row.section, row.studentId, Object.keys(payload));
        const household = row.section === 'HOUSEHOLD' ? row.student.household : null;
        return {
          ...this.toView(row),
          student: { id: row.student.id, name: personName(row.student) },
          guardian: { id: row.parent.id, name: personName(row.parent) },
          snapshot,
          current,
          staleFields: Object.keys(staleFields(snapshot, current, payload)),
          household: household ? { name: household.name, students: household.students.map((s) => ({ id: s.id, name: personName(s) })) } : null,
        };
      }),
    );
    return new PaginatedResponseDto(data, total, query.page, query.pageSize);
  }

  /** The request, when it is the caller's organization's and a section they may review; the order is 403 before 409. */
  private async loadForReview(id: string) {
    const { user, sections } = this.reviewer();
    const request = await this.prisma.studentChangeRequest.findUnique({
      where: { id },
      select: { id: true, organizationId: true, studentId: true, section: true, status: true, payload: true },
    });
    if (!request || request.organizationId !== user.organizationId || !sections.includes(request.section)) {
      throw new ForbiddenException(REQUEST_DENIED);
    }
    await this.assertCanSave(request.section, request.studentId);
    if (request.status !== 'OPEN') throw new ConflictException(REQUEST_REVIEWED);
    return { user, request };
  }

  /** The reviewer could save this section directly (same checks as the direct endpoints). */
  private async assertCanSave(section: ChangeSection, studentId: string): Promise<void> {
    if (section === 'PERSONAL' || section === 'HOUSEHOLD') {
      if (!isAdminRole(this.user)) throw new ForbiddenException(REQUEST_DENIED);
      return;
    }
    if (section === 'HEALTH') {
      await this.health.writeAccess(studentId);
      return;
    }
    const { row } = await this.students.resolveAccess(studentId);
    if (row !== 'admin' && row !== 'staff') throw new ForbiddenException(REQUEST_DENIED);
  }

  /**
   * Writes the proposed values through the direct-save code of the section, inside the request's transaction, so a
   * validation failure leaves both the record and the request untouched. The reviewer is the actor of every write.
   */
  private async write(tx: Prisma.TransactionClient, section: ChangeSection, studentId: string, payload: ChangeValues): Promise<void> {
    switch (section) {
      case 'PERSONAL':
        await this.students.update(studentId, toStudentUpdate(payload) as never, tx);
        return;
      case 'HOUSEHOLD': {
        const { householdId } = await tx.student.findUniqueOrThrow({ where: { id: studentId }, select: { householdId: true } });
        await this.households.save(tx, householdId, payload);
        return;
      }
      case 'EMERGENCY_CONTACTS':
        await this.students.replaceEmergencyContacts(studentId, payload['emergencyContacts'], tx);
        return;
      case 'HEALTH':
        await this.health.replace(studentId, payload, tx);
        return;
    }
  }

  /**
   * Applies the request. If a requested field changed since it was sent, the answer is `409` with `{ current, proposed }`
   * per field until the reviewer repeats it with `confirm: true` (BR .6). A household change reaches every sibling.
   */
  async apply(id: string, input?: ApplyChangeRequestInput): Promise<ChangeRequestView> {
    const { user, request } = await this.loadForReview(id);
    const confirm = input?.confirm === true;
    const updated = await this.prisma.$transaction(async (tx) => {
      // Claim the request first so two reviewers can't both apply it.
      const claimed = await tx.studentChangeRequest.updateMany({
        where: { id, status: 'OPEN' },
        data: { status: 'APPLIED', reviewedById: user.userId, reviewedAt: new Date() },
      });
      if (!claimed.count) throw new ConflictException(REQUEST_REVIEWED);
      const payload = asValues(request.payload);
      const stored = await tx.studentChangeRequest.findUniqueOrThrow({ where: { id }, select: { snapshot: true } });
      const snapshot = asValues(stored.snapshot);
      const current = await currentValues(tx as never, request.section, request.studentId, Object.keys(snapshot));
      const stale = staleFields(snapshot, current, payload);
      if (!confirm && Object.keys(stale).length) {
        throw new ConflictException({ statusCode: 409, error: 'Conflict', message: REQUEST_STALE, code: 'STALE_REQUEST', fields: stale });
      }
      await this.write(tx, request.section, request.studentId, payload);
      return tx.studentChangeRequest.findUniqueOrThrow({ where: { id } });
    });
    await this.notifyReviewed(id, user.userId);
    return this.toView(updated);
  }

  async reject(id: string, reason: unknown): Promise<ChangeRequestView> {
    const trimmed = normalizeReason(reason);
    const { user } = await this.loadForReview(id);
    const claimed = await this.prisma.studentChangeRequest.updateMany({
      where: { id, status: 'OPEN' },
      data: { status: 'REJECTED', reason: trimmed, reviewedById: user.userId, reviewedAt: new Date() },
    });
    if (!claimed.count) throw new ConflictException(REQUEST_REVIEWED);
    await this.notifyReviewed(id, user.userId);
    return this.toView(await this.prisma.studentChangeRequest.findUniqueOrThrow({ where: { id } }));
  }

  // ── Notifications: a failure is logged and never undoes or fails the request or the review ──

  private async notifyReceived(requestId: string): Promise<void> {
    try {
      await notifyChangeRequestReceived(this.prisma as never, requestId);
    } catch (error) {
      this.logger.error(`Change request ${requestId}: reviewer notification failed: ${errorSummary(error)}`);
    }
  }

  private async notifyReviewed(requestId: string, actorUserId: string): Promise<void> {
    try {
      await notifyChangeRequestReviewed(this.prisma as never, requestId, actorUserId);
    } catch (error) {
      this.logger.error(`Change request ${requestId}: guardian notification failed: ${errorSummary(error)}`);
    }
  }
}
