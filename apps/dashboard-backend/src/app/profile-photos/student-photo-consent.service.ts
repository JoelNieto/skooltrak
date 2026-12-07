import type { AuthUserContext } from '@/auth';
import { BadRequestException, ForbiddenException, Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { STUDENT_DENIED } from '../students/students.service';
import { PhotoConsentInput, PhotoConsentView } from './photo-inputs';
import { canRecordConsent } from './photo-permissions';

export const CONSENT_GUARDIAN_REQUIRED = 'Elige el acudiente que dio la respuesta.';
export const CONSENT_STATUS_INVALID = 'El estado del consentimiento no es válido.';
export const CONSENT_DATE_INVALID = 'La fecha del consentimiento no es válida.';
export const CONSENT_DATE_FUTURE = 'La fecha del consentimiento no puede ser futura.';

const STATUSES = new Set(['GRANTED', 'DENIED', 'PENDING']);

/** Image consent of students (PPL-001 FR .10, BR .8): recorded by staff, one row per student. */
@Injectable({ scope: Scope.REQUEST })
export class StudentPhotoConsentService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get user(): AuthUserContext | undefined {
    return (this.request as { user?: AuthUserContext } | undefined)?.user;
  }

  /** Records (upserts) the consent. Staff of the student's organization with `MANAGE_STUDENTS`; never guardians or students. */
  async record(id: string, input: PhotoConsentInput): Promise<PhotoConsentView> {
    const user = this.user;
    if (!canRecordConsent(user) || !user?.organizationId) throw new ForbiddenException(STUDENT_DENIED);
    const requestedParent = typeof input?.grantedByParentId === 'string' ? input.grantedByParentId : '';
    const student = await this.prisma.student.findUnique({
      where: { id },
      select: { organizationId: true, parents: { where: { id: requestedParent || '-' }, select: { id: true } } },
    });
    if (!student || student.organizationId !== user.organizationId) throw new ForbiddenException(STUDENT_DENIED);

    const status = input?.status;
    if (!STATUSES.has(status)) throw new BadRequestException(CONSENT_STATUS_INVALID);

    let grantedByParentId: string | null = null;
    let grantedAt: Date | null = null;
    if (status !== 'PENDING') {
      // The answer comes from a guardian linked to this student.
      if (!requestedParent || !student.parents.length) throw new BadRequestException(CONSENT_GUARDIAN_REQUIRED);
      grantedByParentId = requestedParent;
      grantedAt = input.grantedAt ? new Date(input.grantedAt) : new Date();
      if (Number.isNaN(grantedAt.getTime())) throw new BadRequestException(CONSENT_DATE_INVALID);
      if (grantedAt.getTime() > Date.now()) throw new BadRequestException(CONSENT_DATE_FUTURE);
    }

    const data = { status, grantedByParentId, grantedAt, recordedById: user.userId };
    const saved = await this.prisma.studentPhotoConsent.upsert({
      where: { studentId: id },
      create: { studentId: id, ...data },
      update: data,
      select: {
        status: true,
        grantedAt: true,
        grantedByParent: { select: { id: true, firstName: true, fatherName: true } },
      },
    });
    return {
      status: saved.status,
      grantedBy: saved.grantedByParent
        ? { id: saved.grantedByParent.id, name: `${saved.grantedByParent.firstName} ${saved.grantedByParent.fatherName}` }
        : null,
      grantedAt: saved.grantedAt,
    };
  }
}
