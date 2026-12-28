import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { OrganizationLanguageController } from './organization-language.controller';
import { OrganizationLanguageService } from './organization-language.service';

/** LOC-001: dashboard API only; `admin-backend` doesn't offer it (D2). */
@Module({
  imports: [PrismaModule],
  controllers: [OrganizationLanguageController],
  providers: [OrganizationLanguageService],
})
export class OrganizationLanguageModule {}
