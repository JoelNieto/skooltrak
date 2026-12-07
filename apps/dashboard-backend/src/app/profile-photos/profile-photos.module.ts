import { STUDENT_PHOTO_ACCESS } from '@/auth';
import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { StudentPhotoAccessService } from './student-photo-access.service';

/**
 * Global so the avatar service in `libs/auth` (which cannot import this app) finds the student
 * relationship rules when it resolves avatars (PPL-001 FR .9).
 */
@Global()
@Module({
  imports: [PrismaModule],
  providers: [StudentPhotoAccessService, { provide: STUDENT_PHOTO_ACCESS, useExisting: StudentPhotoAccessService }],
  exports: [StudentPhotoAccessService, STUDENT_PHOTO_ACCESS],
})
export class ProfilePhotosModule {}
