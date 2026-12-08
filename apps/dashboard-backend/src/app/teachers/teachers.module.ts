import { AuthModule } from '@/auth';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { TeacherPhotosController } from '../profile-photos/teacher-photos.controller';
import { TeacherPhotosService } from '../profile-photos/teacher-photos.service';
import { TeachersController } from './teachers.controller';
import { TeacherSummaryService } from './teacher-summary.service';
import { TeachersService } from './teachers.service';

@Module({
  controllers: [TeachersController, TeacherPhotosController],
  providers: [
    TeachersService,
    TeacherSummaryService,
    TeacherPhotosService,
  ],
  imports: [PrismaModule, AuthModule],
})
export class TeachersModule {}
