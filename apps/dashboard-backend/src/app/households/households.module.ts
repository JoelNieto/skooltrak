import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { StudentsModule } from '../students/students.module';
import { HouseholdsController } from './households.controller';
import { HouseholdsService } from './households.service';

@Module({
  controllers: [HouseholdsController],
  providers: [HouseholdsService],
  imports: [PrismaModule, StudentsModule],
  exports: [HouseholdsService],
})
export class HouseholdsModule {}
