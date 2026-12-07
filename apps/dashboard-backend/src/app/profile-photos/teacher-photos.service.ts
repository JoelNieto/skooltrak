import type { AuthUserContext } from '@/auth';
import { AvatarService, PROFILE_PHOTO_PREFIX } from '@/auth';
import { ForbiddenException, Injectable, Scope } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { TEACHER_ORG_DENIED, TeachersService } from '../teachers/teachers.service';
import { canManagePhotos } from './photo-permissions';

export const TEACHER_PHOTO_DENIED = 'No tienes permiso para cambiar la foto de este docente.';
export const teacherPhotoPrefix = (teacherId: string) => `${PROFILE_PHOTO_PREFIX}teachers/${teacherId}/`;

/** Official photos of teachers (PPL-001 FR .8, BR .6): the teacher themself, or a holder of `MANAGE_PROFILE_PHOTOS`. */
@Injectable({ scope: Scope.REQUEST })
export class TeacherPhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teachers: TeachersService,
    private readonly avatars: AvatarService,
  ) {}

  /** 403 unless the caller is this teacher or a photo manager of the teacher's organization. Returns the current key. */
  private async assertCanManage(user: AuthUserContext | undefined, id: string): Promise<string | null> {
    if (!user?.userId || !user.organizationId) throw new ForbiddenException(TEACHER_ORG_DENIED);
    const teacher = await this.prisma.teacher.findUnique({
      where: { id },
      select: { organizationId: true, userId: true, photoKey: true },
    });
    if (!teacher || teacher.organizationId !== user.organizationId) throw new ForbiddenException(TEACHER_ORG_DENIED);
    const self = !!teacher.userId && teacher.userId === user.userId;
    if (!self && !canManagePhotos(user)) throw new ForbiddenException(TEACHER_PHOTO_DENIED);
    return teacher.photoKey;
  }

  async createUploadUrl(user: AuthUserContext | undefined, id: string, mimeType: string, size: number) {
    await this.assertCanManage(user, id);
    return this.avatars.createPhotoUploadUrl(teacherPhotoPrefix(id), mimeType, size);
  }

  async setPhoto(user: AuthUserContext | undefined, id: string, storageKey: string) {
    const previous = await this.assertCanManage(user, id);
    this.avatars.assertValidPhotoKey(teacherPhotoPrefix(id), storageKey);
    const photoUpdatedAt = new Date();
    await this.prisma.teacher.update({ where: { id }, data: { photoKey: storageKey, photoUpdatedAt } });
    if (previous && previous !== storageKey) await this.avatars.deletePhoto(previous);
    return { hasPhoto: true, photoUpdatedAt };
  }

  async removePhoto(user: AuthUserContext | undefined, id: string) {
    const previous = await this.assertCanManage(user, id);
    const photoUpdatedAt = new Date();
    await this.prisma.teacher.update({ where: { id }, data: { photoKey: null, photoUpdatedAt } });
    if (previous) await this.avatars.deletePhoto(previous);
    return { hasPhoto: false, photoUpdatedAt };
  }

  /**
   * The teacher's picture for anyone who may open the profile (S02 rows): the official photo, else the
   * account's own `image` (FR .9); empty when neither exists.
   */
  async getPhotoUrl(user: AuthUserContext | undefined, id: string): Promise<{ url: string }> {
    await this.teachers.assertCanOpen(user, id);
    const teacher = await this.prisma.teacher.findUnique({
      where: { id },
      select: { photoKey: true, user: { select: { image: true } } },
    });
    if (teacher?.photoKey) return { url: (await this.avatars.getPhotoUrl(teacher.photoKey)) ?? '' };
    const image = teacher?.user?.image;
    if (!image) return { url: '' };
    if (image.startsWith('http')) return { url: image };
    return { url: (await this.avatars.getAvatarUrl(image)) ?? '' };
  }
}
