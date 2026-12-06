import { AuthModule } from '@/auth';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { AdminHomeController } from './admin-home.controller';
import { AdminHomeService } from './admin-home.service';
import { CLOCK, systemClock } from './home-time';
import { ParentCoursesService } from './parent-courses.service';
import { ParentHomeController } from './parent-home.controller';
import { ParentHomeService } from './parent-home.service';
import { StudentHomeController } from './student-home.controller';
import { StudentHomeService } from './student-home.service';
import { SubmissionFileStorage } from './submission-file-storage';
import { TeacherHomeController } from './teacher-home.controller';
import { TeacherHomeService } from './teacher-home.service';

/** Persona home dashboards: read models over other contexts (HOM-001). */
@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [TeacherHomeController, StudentHomeController, ParentHomeController, AdminHomeController],
  providers: [
    TeacherHomeService,
    StudentHomeService,
    ParentHomeService,
    ParentCoursesService,
    SubmissionFileStorage,
    AdminHomeService,
    { provide: CLOCK, useValue: systemClock },
  ],
})
export class HomeModule {}
