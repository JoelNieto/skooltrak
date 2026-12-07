import { AuthModule } from '@/auth';
import { Module } from '@nestjs/common';
import { GradesModule } from '../grades/grades.module';
import { PrismaModule } from '../prisma.module';
import { StudentsController } from './students.controller';
import { StudentPhotosController } from '../profile-photos/student-photos.controller';
import { StudentPhotoConsentService } from '../profile-photos/student-photo-consent.service';
import { StudentPhotosService } from '../profile-photos/student-photos.service';
import { StudentsService } from './students.service';

@Module({
  controllers: [StudentsController, StudentPhotosController],
  providers: [
    StudentsService,
    StudentPhotosService,
    StudentPhotoConsentService,
  ],
  imports: [PrismaModule, GradesModule, AuthModule],
})
export class StudentsModule {}
