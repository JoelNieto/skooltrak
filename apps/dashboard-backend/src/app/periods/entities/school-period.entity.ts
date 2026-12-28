import { ApiProperty } from '@nestjs/swagger';
import { PeriodClosureActor } from './period-closure.entity';

/** A period as a school sees it. */
export class SchoolPeriod {
  @ApiProperty()
  id: string;
  @ApiProperty()
  year: number;
  @ApiProperty()
  name: string;
  @ApiProperty()
  shortName: string;
  @ApiProperty()
  startDate: Date;
  @ApiProperty()
  endDate: Date;
  @ApiProperty({ description: "True for the school's own period, false for a global one" })
  custom: boolean;
  @ApiProperty({ description: "This school's grade columns and habit evaluations in the period" })
  usage: number;
  @ApiProperty({
    enum: ['OPEN', 'IN_REVIEW', 'CLOSED'],
    enumName: 'PeriodState',
    description: 'Abierto, En revisión (past the grade deadline) or Cerrado (closed by the school)',
  })
  state: 'OPEN' | 'IN_REVIEW' | 'CLOSED';
  @ApiProperty({ description: 'Last day (YYYY-MM-DD) teachers may grade: the end date plus the grace days' })
  gradeDeadline: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When the period was closed; null when it is not closed' })
  closedAt: string | null;
  @ApiProperty({ type: PeriodClosureActor, nullable: true, description: 'Who closed the period; null when it is not closed' })
  closedBy: PeriodClosureActor | null;
}

/** A school's periods for one year and whether they are its own or the global ones. */
export class SchoolPeriodsYear {
  @ApiProperty()
  year: number;
  @ApiProperty({ description: 'True when the school uses its own periods this year' })
  custom: boolean;
  @ApiProperty({ type: SchoolPeriod, isArray: true })
  periods: SchoolPeriod[];
}
