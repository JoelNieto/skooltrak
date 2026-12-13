import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { AccountsService } from './accounts.service';

/**
 * STO-001-S09: what the store needs from finance to charge an order to the family account. The writes themselves
 * are the functions of store-charges.ts, which take the store's transaction.
 */
@Injectable()
export class StoreChargesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
  ) {}

  /**
   * BR .14 / .15: the family account of each student in the school, after syncing the school's accounts (as manual
   * charges do). A student missing from the map has no account in this school.
   */
  async accountsOf(schoolId: string, studentIds: string[]): Promise<Map<string, string>> {
    if (!studentIds.length) return new Map();
    await this.accounts.sync(schoolId);
    const links = await this.prisma.familyAccountStudent.findMany({
      where: { schoolId, studentId: { in: studentIds } },
      select: { studentId: true, accountId: true },
    });
    return new Map(links.map((l) => [l.studentId, l.accountId]));
  }
}
