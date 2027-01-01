import { OMITTED_BY_DEFAULT } from '@/auth/prisma-omit';
import { PrismaClient } from '@generated/prisma';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

export { OMITTED_BY_DEFAULT };

/** `omit` for a student profile: brings back the personal details omitted by default. */
export const STUDENT_PERSONAL_DETAILS = {
  birthDate: false,
  phone: false,
} as const;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env['DATABASE_URL'],
    });
    super({ adapter, omit: OMITTED_BY_DEFAULT });
  }
  async onModuleInit() {
    // Skip DB when exporting OpenAPI (see tools/generate-openapi-*.ts)
    if (process.env['OPENAPI_EXPORT'] === 'true') {
      return;
    }
    await this.$connect();
  }
}
