import { AuthModule } from '@/auth';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { TeacherPhotosController } from '../profile-photos/teacher-photos.controller';
import { TeacherPhotosService } from '../profile-photos/teacher-photos.service';
import { TeachersController } from './teachers.controller';
import { TeachersService } from './teachers.service';

@Module({
  controllers: [TeachersController, TeacherPhotosController],
  providers: [
    TeachersService,
    TeacherPhotosService,
  ],
  imports: [PrismaModule, AuthModule],
})
export class TeachersModule {}
