import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { SchoolsModule } from '../schools/schools.module';
import { AccountDeletionService } from './account-deletion.service';
import { MeController } from './me.controller';
import { MeService } from './me.service';

/** `v1/me/*`: the caller's own data for the mobile app (MOB-001). Devices live in the push module. */
@Module({
  imports: [PrismaModule, SchoolsModule],
  controllers: [MeController],
  providers: [MeService, AccountDeletionService],
})
export class MeModule {}
