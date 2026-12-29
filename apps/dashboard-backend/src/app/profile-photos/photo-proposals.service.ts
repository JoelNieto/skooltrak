import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import type { AuthUserContext } from '@/auth';
import { AvatarService, PROFILE_PHOTO_PREFIX } from '@/auth';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  Scope,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { notifyPhotoProposalReviewed } from '../notifications/parent-notifications';
import { PrismaService } from '../prisma.service';
import { STUDENT_DENIED } from '../students/students.service';
import { MyPhotoProposalView, PhotoProposalReviewItem, PhotoProposalView } from './photo-inputs';
import { canManagePhotos, isFamilyRole } from './photo-permissions';
import { studentPhotoPrefix } from './student-photos.service';
import { errorSummary } from '../error-summary';

export const PROPOSAL_DENIED = 'No tienes acceso a esta propuesta.';
export const PROPOSAL_REVIEWED = 'Esta propuesta ya fue revisada.';
export const PROPOSAL_STATUS_INVALID = 'El estado no es válido.';
export const PROPOSAL_REASON_INVALID = 'El motivo no puede superar los 300 caracteres.';
export const PROPOSAL_COPY_FAILED = 'No se pudo guardar la foto. Inténtalo de nuevo.';
export const REASON_MAX = 300;

const STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED']);
type Status = 'PENDING' | 'APPROVED' | 'REJECTED';

/** Where a guardian's proposed photos for one child are stored (BR .5, .9). */
export const proposalPrefix = (studentId: string, parentId: string) => `${PROFILE_PHOTO_PREFIX}proposals/${studentId}/${parentId}/`;

const personName = (p: { firstName: string; fatherName: string }) => `${p.firstName} ${p.fatherName}`.trim();

/**
 * Guardian photo proposals and their review (PPL-001 FR .11, BR .9). A guardian proposes a photo for
 * their child; a new proposal replaces the pending one (the old row and its object are deleted, so the
 * table keeps only reviewed proposals as history). Reviewers (`MANAGE_PROFILE_PHOTOS`) approve (the
 * photo becomes the student's official photo and the approver is recorded) or reject.
 */
@Injectable({ scope: Scope.REQUEST })
export class PhotoProposalsService {
  private readonly logger = new Logger(PhotoProposalsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly avatars: AvatarService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get user(): AuthUserContext | undefined {
    return (this.request as { user?: AuthUserContext } | undefined)?.user;
  }

  // ── Guardian ─────────────────────────────────────────────────────────────

  /** The caller's parent link to the student (any organization of the session, like the profile); 403 for anyone else. */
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

  async createUploadUrl(studentId: string, mimeType: string, size: number) {
    const { parentId } = await this.assertGuardian(studentId);
    return this.avatars.createPhotoUploadUrl(proposalPrefix(studentId, parentId), mimeType, size);
  }

  /** Creates the pending proposal; a pending one of the same guardian for the same child is replaced (BR .9). */
  async propose(studentId: string, storageKey: string): Promise<PhotoProposalView> {
    const { parentId, organizationId } = await this.assertGuardian(studentId);
    this.avatars.assertValidPhotoKey(proposalPrefix(studentId, parentId), storageKey);
    const replaced = await this.prisma.studentPhotoProposal.findMany({
      where: { studentId, parentId, status: 'PENDING' },
      select: { id: true, photoKey: true },
    });
    const created = await this.prisma.$transaction(async (tx) => {
      if (replaced.length) await tx.studentPhotoProposal.deleteMany({ where: { id: { in: replaced.map((r) => r.id) } } });
      return tx.studentPhotoProposal.create({
        data: { organizationId, studentId, parentId, photoKey: storageKey, status: 'PENDING' },
      });
    });
    for (const old of replaced) if (old.photoKey !== storageKey) await this.avatars.deletePhoto(old.photoKey);
    return this.toView(created);
  }

  /** The caller's latest proposal for the child, or `null`; the preview is theirs to see while it is pending. */
  async mine(studentId: string): Promise<MyPhotoProposalView> {
    const { parentId } = await this.assertGuardian(studentId);
    const latest = await this.prisma.studentPhotoProposal.findFirst({
      where: { studentId, parentId },
      orderBy: { createdAt: 'desc' },
    });
    return { proposal: latest ? await this.toView(latest) : null };
  }

  private async toView(row: {
    id: string;
    status: Status;
    photoKey: string;
    rejectionReason: string | null;
    createdAt: Date;
    reviewedAt: Date | null;
  }): Promise<PhotoProposalView> {
    return {
      id: row.id,
      status: row.status,
      rejectionReason: row.rejectionReason,
      createdAt: row.createdAt,
      reviewedAt: row.reviewedAt,
      previewUrl: row.status === 'PENDING' ? await this.avatars.getPhotoUrl(row.photoKey) : null,
    };
  }

  // ── Review ───────────────────────────────────────────────────────────────

  /** Staff of an organization who hold `MANAGE_PROFILE_PHOTOS` (admins implicitly); never a guardian or student. */
  private assertReviewer(): AuthUserContext & { organizationId: string } {
    const user = this.user;
    if (!canManagePhotos(user) || isFamilyRole(user) || !user?.organizationId) throw new ForbiddenException(PROPOSAL_DENIED);
    return user as AuthUserContext & { organizationId: string };
  }

  async list(query: FetchDataQueryDto, status = 'PENDING') {
    const user = this.assertReviewer();
    if (!STATUSES.has(status)) throw new BadRequestException(PROPOSAL_STATUS_INVALID);
    const where = { organizationId: user.organizationId, status: status as Status };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.studentPhotoProposal.findMany({
        where,
        orderBy: { createdAt: status === 'PENDING' ? 'asc' : 'desc' },
        skip: query.skip,
        take: query.pageSize,
        select: {
          id: true,
          status: true,
          photoKey: true,
          rejectionReason: true,
          createdAt: true,
          reviewedAt: true,
          student: { select: { id: true, firstName: true, fatherName: true, photoKey: true } },
          parent: { select: { id: true, firstName: true, fatherName: true } },
        },
      }),
      this.prisma.studentPhotoProposal.count({ where }),
    ]);
    const data: PhotoProposalReviewItem[] = await Promise.all(
      rows.map(async (row) => ({
        ...(await this.toView(row)),
        student: { id: row.student.id, name: personName(row.student) },
        guardian: { id: row.parent.id, name: personName(row.parent) },
        currentPhotoUrl: row.student.photoKey ? await this.avatars.getPhotoUrl(row.student.photoKey) : null,
      })),
    );
    return new PaginatedResponseDto(data, total, query.page, query.pageSize);
  }

  private async loadForReview(id: string) {
    const user = this.assertReviewer();
    const proposal = await this.prisma.studentPhotoProposal.findUnique({
      where: { id },
      select: {
        id: true,
        organizationId: true,
        studentId: true,
        photoKey: true,
        status: true,
        student: { select: { photoKey: true } },
      },
    });
    if (!proposal || proposal.organizationId !== user.organizationId) throw new ForbiddenException(PROPOSAL_DENIED);
    if (proposal.status !== 'PENDING') throw new ConflictException(PROPOSAL_REVIEWED);
    return { user, proposal };
  }

  /**
   * The proposed photo becomes the student's official photo under `profile-photos/students/{id}/`, the
   * previous official photo and the proposal object are deleted, and the approver is recorded. The consent
   * is not touched (BR .8): without *Autorizado* the photo stays hidden from non-privileged viewers.
   */
  async approve(id: string): Promise<PhotoProposalView> {
    const { user, proposal } = await this.loadForReview(id);
    let newKey: string;
    try {
      newKey = await this.avatars.copyPhoto(proposal.photoKey, studentPhotoPrefix(proposal.studentId));
    } catch (error) {
      this.logger.error(`Photo proposal ${id}: copy failed: ${(error as Error).message}`);
      throw new InternalServerErrorException(PROPOSAL_COPY_FAILED);
    }
    const reviewedAt = new Date();
    const previous = proposal.student.photoKey;
    let updated;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        // Claim the proposal first so two reviewers can't both approve it.
        const claimed = await tx.studentPhotoProposal.updateMany({
          where: { id, status: 'PENDING' },
          data: { status: 'APPROVED', reviewedById: user.userId, reviewedAt },
        });
        if (!claimed.count) throw new ConflictException(PROPOSAL_REVIEWED);
        await tx.student.update({ where: { id: proposal.studentId }, data: { photoKey: newKey, photoUpdatedAt: reviewedAt } });
        return tx.studentPhotoProposal.findUniqueOrThrow({ where: { id } });
      });
    } catch (error) {
      await this.avatars.deletePhoto(newKey);
      throw error;
    }
    if (previous && previous !== newKey) await this.avatars.deletePhoto(previous);
    await this.avatars.deletePhoto(proposal.photoKey);
    await this.notify(id, user.userId);
    return this.toView(updated);
  }

  async reject(id: string, reason?: string): Promise<PhotoProposalView> {
    const trimmed = typeof reason === 'string' ? reason.trim() : '';
    if (reason !== undefined && reason !== null && typeof reason !== 'string') throw new BadRequestException(PROPOSAL_REASON_INVALID);
    if (trimmed.length > REASON_MAX) throw new BadRequestException(PROPOSAL_REASON_INVALID);
    const { user, proposal } = await this.loadForReview(id);
    const claimed = await this.prisma.studentPhotoProposal.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'REJECTED', rejectionReason: trimmed || null, reviewedById: user.userId, reviewedAt: new Date() },
    });
    if (!claimed.count) throw new ConflictException(PROPOSAL_REVIEWED);
    await this.avatars.deletePhoto(proposal.photoKey);
    await this.notify(id, user.userId);
    return this.toView(await this.prisma.studentPhotoProposal.findUniqueOrThrow({ where: { id } }));
  }

  /** The guardian's notification; a failure is logged and never undoes or fails the review. */
  private async notify(proposalId: string, actorUserId: string): Promise<void> {
    try {
      await notifyPhotoProposalReviewed(this.prisma as never, proposalId, actorUserId);
    } catch (error) {
      this.logger.error(`Photo proposal ${proposalId}: notification failed: ${errorSummary(error)}`);
    }
  }
}
