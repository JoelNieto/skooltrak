import { PrismaClient } from '@generated/prisma';
import { PrismaPg } from '@prisma/adapter-pg';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { OMITTED_BY_DEFAULT } from './prisma-omit';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env['DATABASE_URL']!,
    });
    super({ adapter, omit: OMITTED_BY_DEFAULT });
  }
  async onModuleInit() {
    await this.$connect();
  }
}
