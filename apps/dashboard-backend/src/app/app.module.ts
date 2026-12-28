import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';

import { ApiExceptionFilter, AuthModule } from '@/auth';
import { AssignmentSubmissionsModule } from './assignment-submissions/assignment-submissions.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { AttendanceModule } from './attendance/attendance.module';
import { ClassGroupsModule } from './class-groups/class-groups.module';
import { CommunicationModule } from './communication/communication.module';
import { CoursesModule } from './courses/courses.module';
import { DegreesModule } from './degrees/degrees.module';
import { FilesModule } from './files/files.module';
import { FinanceModule } from './finance/finance.module';
import { GradeBucketsModule } from './grade-buckets/grade-buckets.module';
import { GradeMetricsModule } from './grade-metrics/grade-metrics.module';
import { GradeReportModule } from './grade-report/grade-report.module';
import { GradebookModule } from './gradebook/gradebook.module';
import { NotificationsModule } from './notifications/notifications.module';
import { GradesModule } from './grades/grades.module';
import { GroupsSchedulesModule } from './groups-schedules/groups-schedules.module';
import { HabitEvaluationsModule } from './habit-evaluations/habit-evaluations.module';
import { HabitMetricsModule } from './habit-metrics/habit-metrics.module';
import { ImportsModule } from './imports/imports.module';
import { ChangeRequestsModule } from './change-requests/change-requests.module';
import { HouseholdsModule } from './households/households.module';
import { ParentsModule } from './parents/parents.module';
import { OrganizationLanguageModule } from './organization-language/organization-language.module';
import { PeriodsModule } from './periods/periods.module';
import { PrismaModule } from './prisma.module';
import { ProfilePhotosModule } from './profile-photos/profile-photos.module';
import { PushModule } from './push/push.module';
import { MeModule } from './me/me.module';
import { QuizzesModule } from './quizzes/quizzes.module';
import { SchoolsModule } from './schools/schools.module';
import { StoreModule } from './store/store.module';
import { StudentGradesModule } from './student-grades/student-grades.module';
import { StudentsModule } from './students/students.module';
import { StudyPlansModule } from './study-plans/study-plans.module';
import { SubjectsModule } from './subjects/subjects.module';
import { TeachersModule } from './teachers/teachers.module';
import { HomeModule } from './home/home.module';

const openApiExport = process.env['OPENAPI_EXPORT'] === 'true';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AuthModule,
    PushModule,
    MeModule,
    OrganizationLanguageModule,
    ...(openApiExport ? [] : [ScheduleModule.forRoot()]),
    PrismaModule,
    ProfilePhotosModule,
    SchoolsModule,
    SubjectsModule,
    DegreesModule,
    CoursesModule,
    StudyPlansModule,
    TeachersModule,
    StudentsModule,
    HouseholdsModule,
    ChangeRequestsModule,
    AssignmentsModule,
    AssignmentSubmissionsModule,
    AttendanceModule,
    ClassGroupsModule,
    QuizzesModule,
    GradeMetricsModule,
    PeriodsModule,
    GradesModule,
    GradebookModule,
    NotificationsModule,
    GradeBucketsModule,
    StudentGradesModule,
    GroupsSchedulesModule,
    FilesModule,
    ParentsModule,
    CommunicationModule,
    HabitEvaluationsModule,
    HabitMetricsModule,
    GradeReportModule,
    FinanceModule,
    StoreModule,
    ImportsModule,
    HomeModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
export class AppModule {}
