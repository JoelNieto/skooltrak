import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { AttendanceController } from './attendance.controller';
import { StudentsModule } from '../students/students.module';
import { AttendanceService } from './attendance.service';

@Module({
  controllers: [AttendanceController],
  providers: [
    AttendanceService,
  ],
  imports: [PrismaModule, StudentsModule],
  exports: [AttendanceService],
})
export class AttendanceModule {}
