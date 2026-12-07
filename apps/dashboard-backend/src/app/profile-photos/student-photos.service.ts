import type { AuthUserContext } from '@/auth';
import { AvatarService, PROFILE_PHOTO_PREFIX } from '@/auth';
import { ForbiddenException, Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { STUDENT_DENIED, StudentsService } from '../students/students.service';
import { canManagePhotos, isFamilyRole, seesUnconsentedPhoto } from './photo-permissions';
import { StudentPhotoAccessService } from './student-photo-access.service';

export const studentPhotoPrefix = (studentId: string) => `${PROFILE_PHOTO_PREFIX}students/${studentId}/`;

/** Official photos of students (PPL-001 FR .7, .9; BR .5, .7). */
@Injectable({ scope: Scope.REQUEST })
export class StudentPhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly students: StudentsService,
    private readonly avatars: AvatarService,
    private readonly access: StudentPhotoAccessService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get user(): AuthUserContext | undefined {
    return (this.request as { user?: AuthUserContext } | undefined)?.user;
  }

  /**
   * Only holders of `MANAGE_PROFILE_PHOTOS` who are staff of the student's organization may change
   * the photo; guardians and students may not (they propose in S05). Returns the current key.
   */
  private async assertCanManage(id: string): Promise<string | null> {
    const user = this.user;
    if (!canManagePhotos(user) || isFamilyRole(user) || !user?.organizationId) throw new ForbiddenException(STUDENT_DENIED);
    const student = await this.prisma.student.findUnique({
      where: { id },
      select: { organizationId: true, photoKey: true },
    });
    if (!student || student.organizationId !== user.organizationId) throw new ForbiddenException(STUDENT_DENIED);
    return student.photoKey;
  }

  async createUploadUrl(id: string, mimeType: string, size: number) {
    await this.assertCanManage(id);
    return this.avatars.createPhotoUploadUrl(studentPhotoPrefix(id), mimeType, size);
  }

  async setPhoto(id: string, storageKey: string) {
    const previous = await this.assertCanManage(id);
    this.avatars.assertValidPhotoKey(studentPhotoPrefix(id), storageKey);
    const photoUpdatedAt = new Date();
    await this.prisma.student.update({ where: { id }, data: { photoKey: storageKey, photoUpdatedAt } });
    if (previous && previous !== storageKey) await this.avatars.deletePhoto(previous);
    return { hasPhoto: true, photoUpdatedAt };
  }

  async removePhoto(id: string) {
    const previous = await this.assertCanManage(id);
    const photoUpdatedAt = new Date();
    await this.prisma.student.update({ where: { id }, data: { photoKey: null, photoUpdatedAt } });
    if (previous) await this.avatars.deletePhoto(previous);
    return { hasPhoto: false, photoUpdatedAt };
  }

  /** The photo URL for a caller who holds a row for the student (403 otherwise); empty when there is none. */
  async getPhotoUrl(id: string): Promise<{ url: string }> {
    const { row } = await this.students.resolveAccess(id);
    const student = await this.prisma.student.findUnique({
      where: { id },
      select: { photoKey: true, photoConsent: { select: { status: true } } },
    });
    if (!student?.photoKey) return { url: '' };
    // Not *Autorizado* (or no row yet): only admins, guardians and photo managers get it (BR .8), the rest an empty url.
    if ((student.photoConsent?.status ?? 'PENDING') !== 'GRANTED' && !seesUnconsentedPhoto(row, this.user as AuthUserContext)) {
      return { url: '' };
    }
    return { url: (await this.avatars.getPhotoUrl(student.photoKey)) ?? '' };
  }

  /**
   * Photo URLs for many students (rosters, gradebook, participants): only those with a photo that the
   * caller holds a row for appear; the rest are absent (initials). Two relationship queries in total.
   */
  async getPhotoUrls(studentIds: string[]): Promise<Record<string, string>> {
    const user = this.user;
    const ids = [...new Set((Array.isArray(studentIds) ? studentIds : []).filter((x) => typeof x === 'string'))].slice(0, 500);
    if (!user?.userId || !ids.length) return {};
    const withPhoto = await this.prisma.student.findMany({
      where: { id: { in: ids }, photoKey: { not: null } },
      select: { id: true, photoKey: true },
    });
    const visible = await this.access.visiblePhotoStudentIds(user, withPhoto.map((s) => s.id));
    const result: Record<string, string> = {};
    await Promise.all(
      withPhoto
        .filter((s) => visible.has(s.id))
        .map(async (s) => {
          const url = await this.avatars.getPhotoUrl(s.photoKey as string);
          if (url) result[s.id] = url;
        }),
    );
    return result;
  }
}
