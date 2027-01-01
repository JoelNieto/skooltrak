import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

/** Query of `GET /me/quizzes`. */
export class StudentQuizQueryDto {
  @ApiPropertyOptional({
    type: Boolean,
    description: 'Only those open, in progress, or opening within 7 days (the home)',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  soon?: string;
}
