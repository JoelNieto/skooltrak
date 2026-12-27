import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../home/home-time';
import { PrismaModule } from '../prisma.module';
import { PeriodsController } from './periods.controller';
import { PeriodsService } from './periods.service';

@Module({
  controllers: [PeriodsController],
  providers: [
    PeriodsService,
    { provide: CLOCK, useValue: systemClock },
  ],
  imports: [PrismaModule],
})
export class PeriodsModule {}
