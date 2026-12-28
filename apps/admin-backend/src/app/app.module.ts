import { SpanishApiExceptionFilter, AuthModule } from '@/auth';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PlatformAdminGuard } from './platform-admin.guard';
import { PrismaModule } from './prisma.module';
import { SchoolsModule } from './schools/schools.module';
import { SubjectsModule } from './subjects/subjects.module';
import { GradeMetricsModule } from './grade-metrics/grade-metrics.module';
import { PeriodsModule } from './periods/periods.module';
import { HabitMetricsModule } from './habit-metrics/habit-metrics.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    SchoolsModule,
    SubjectsModule,
    AuthModule,
    GradeMetricsModule,
    HabitMetricsModule,
    PeriodsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Every route of this app, including the ones AuthModule mounts, is for platform admins only.
    { provide: APP_GUARD, useClass: PlatformAdminGuard },
    { provide: APP_FILTER, useClass: SpanishApiExceptionFilter },
  ],
})
export class AppModule {}
