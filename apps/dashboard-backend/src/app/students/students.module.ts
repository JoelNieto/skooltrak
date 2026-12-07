import { AuthModule } from '@/auth';
import { Module } from '@nestjs/common';
import { GradesModule } from '../grades/grades.module';
import { PrismaModule } from '../prisma.module';
import { StudentsController } from './students.controller';
import { StudentPhotosController } from '../profile-photos/student-photos.controller';
import { PhotoProposalsController } from '../profile-photos/photo-proposals.controller';
import { PhotoProposalsService } from '../profile-photos/photo-proposals.service';
import { StudentPhotoConsentService } from '../profile-photos/student-photo-consent.service';
import { StudentPhotosService } from '../profile-photos/student-photos.service';
import { StudentsService } from './students.service';

@Module({
  controllers: [StudentsController, StudentPhotosController, PhotoProposalsController],
  providers: [
    StudentsService,
    StudentPhotosService,
    StudentPhotoConsentService,
    PhotoProposalsService,
  ],
  imports: [PrismaModule, GradesModule, AuthModule],
})
export class StudentsModule {}
