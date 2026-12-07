import { Module } from '@nestjs/common';
import { HouseholdsModule } from '../households/households.module';
import { PrismaModule } from '../prisma.module';
import { StudentsModule } from '../students/students.module';
import { ChangeRequestsController, StudentChangeRequestsController } from './change-requests.controller';
import { ChangeRequestsService } from './change-requests.service';

@Module({
  controllers: [StudentChangeRequestsController, ChangeRequestsController],
  providers: [ChangeRequestsService],
  imports: [PrismaModule, StudentsModule, HouseholdsModule],
})
export class ChangeRequestsModule {}
