import { AuthModule } from '@/auth';
import { Module } from '@nestjs/common';
import { GradesModule } from '../grades/grades.module';
import { CLOCK, systemClock } from '../home/home-time';
import { StudentHomeService } from '../home/student-home.service';
import { PrismaModule } from '../prisma.module';
import { StudentHealthController } from './student-health.controller';
import { StudentHealthService } from './student-health.service';
import { StudentHealthStorage } from './student-health-storage';
import { StudentsController } from './students.controller';
import { StudentPhotosController } from '../profile-photos/student-photos.controller';
import { PhotoProposalsController } from '../profile-photos/photo-proposals.controller';
import { PhotoProposalsService } from '../profile-photos/photo-proposals.service';
import { StudentPhotoConsentService } from '../profile-photos/student-photo-consent.service';
import { StudentPhotosService } from '../profile-photos/student-photos.service';
import { StudentsService } from './students.service';
import { StudentSummaryService } from './student-summary.service';

@Module({
  controllers: [StudentsController, StudentHealthController, StudentPhotosController, PhotoProposalsController],
  providers: [
    StudentsService,
    StudentHealthService,
    StudentHealthStorage,
    StudentSummaryService,
    // The summary reuses the student home's figures (HOM-001); the module is not imported, to keep it apart.
    StudentHomeService,
    { provide: CLOCK, useValue: systemClock },
    StudentPhotosService,
    StudentPhotoConsentService,
    PhotoProposalsService,
  ],
  imports: [PrismaModule, GradesModule, AuthModule],
  exports: [StudentsService, StudentHealthService],
})
export class StudentsModule {}
