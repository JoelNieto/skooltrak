import { PartialType } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { GRACE_DAYS_INVALID } from '../../periods/period-closure';
import { CreateSchoolInput } from './create-school.input';

export class UpdateSchoolInput extends PartialType(CreateSchoolInput) {
    id: string;

    currentYear?: number;

    schoolYearStartMonth?: number;

    /** Days after a period ends during which its teachers may still grade (0–60); applies to every period that isn't closed (ASM-002 BR .1). */
    @IsOptional()
    @IsInt({ message: GRACE_DAYS_INVALID })
    @Min(0, { message: GRACE_DAYS_INVALID })
    @Max(60, { message: GRACE_DAYS_INVALID })
    gradeGraceDays?: number;
}
