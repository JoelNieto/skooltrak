import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { notifyStoreReopened } from '../notifications/store-notifications';
import { PrismaService } from '../prisma.service';
import { PushService } from '../push/push.service';

/**
 * STO-001-S07 BR .6: every hour, a PAUSED store whose return date has passed is stored OPEN (the pause is cleared,
 * as the next write of BR .6 would) and its subscribers are told. Subscribers of a store a write already reopened
 * are told too. A failure on one school never stops the others, and one that failed is retried next hour.
 */
@Injectable()
export class StoreReopenService {
  private readonly log = new Logger(StoreReopenService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly push?: PushService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async runDue(now = new Date()): Promise<number> {
    const due = await this.prisma.storeSettings.findMany({
      where: { status: 'PAUSED', reopensAt: { not: null, lte: now } },
      select: { schoolId: true },
    });
    if (due.length > 0) {
      await this.prisma.storeSettings.updateMany({
        where: { schoolId: { in: due.map((d) => d.schoolId) }, status: 'PAUSED', reopensAt: { not: null, lte: now } },
        data: { status: 'OPEN', pauseMessage: null, reopensAt: null },
      });
    }
    // Includes stores a write already reopened (BR .6) whose subscribers hadn't been told yet.
    const waiting = await this.prisma.storeReopenSubscription.findMany({
      where: { school: { storeSettings: { is: { status: 'OPEN' } } } },
      select: { schoolId: true },
      distinct: ['schoolId'],
    });
    let reopened = 0;
    for (const { schoolId } of waiting) {
      try {
        await notifyStoreReopened(this.prisma as never, schoolId, { push: this.push });
        reopened++;
      } catch (error) {
        this.log.error(`Reopen notice for school ${schoolId} failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      }
    }
    return reopened;
  }
}
