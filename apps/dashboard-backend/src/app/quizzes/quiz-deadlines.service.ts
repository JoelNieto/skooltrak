import { Inject, Injectable, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CLOCK, Clock, systemClock } from '../home/home-time';
import { PrismaService } from '../prisma.service';
import { handInExpired } from './quiz-attempts.sql';

/** BR-ACA-004.8: an attempt whose time ran out is handed in, whether or not the student's page is open. */
@Injectable()
export class QuizDeadlinesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  /** Safe to run on several instances at once. */
  @Cron(CronExpression.EVERY_MINUTE)
  async handInOutOfTime(): Promise<number> {
    return handInExpired(this.prisma, this.clock.now());
  }
}
