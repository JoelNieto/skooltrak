import { ApiProperty } from '@nestjs/swagger';

/** Who closed or reopened a period. */
export class PeriodClosureActor {
  @ApiProperty()
  id: string;
  @ApiProperty()
  name: string;
}

/** One close or reopen of a period, as listed in its history (FR-ASM-002.8). */
export class PeriodClosureEventView {
  @ApiProperty()
  id: string;
  @ApiProperty({ enum: ['CLOSE', 'REOPEN'], enumName: 'PeriodClosureAction' })
  action: 'CLOSE' | 'REOPEN';
  @ApiProperty({ type: String, nullable: true, description: 'The reopen reason; null for a close' })
  reason: string | null;
  @ApiProperty({ type: String, format: 'date-time' })
  at: string;
  @ApiProperty({ type: PeriodClosureActor, nullable: true, description: 'Null when the user no longer exists' })
  by: PeriodClosureActor | null;
}
