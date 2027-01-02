import { FetchDataQueryDto } from '@/api-contracts';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { QUIZ_STATES, QuizState } from '../quiz-state';

export const QUIZ_SORT_KEYS = ['title', 'course', 'questions', 'updatedAt'] as const;

/**
 * Query of `GET /quizzes`: search (title or course name), `courseId`, `schoolId`, `state` and the order.
 * Without an order: the last saved first.
 */
export class QuizListQueryDto extends FetchDataQueryDto {
  @ApiPropertyOptional({ enum: QUIZ_SORT_KEYS })
  @IsOptional()
  @IsString()
  override orderBy?: string = undefined;

  @ApiPropertyOptional({ enum: QUIZ_STATES })
  @IsOptional()
  @IsIn([...QUIZ_STATES])
  state?: QuizState;
}

export const SHARED_QUIZ_SORT_KEYS = ['title', 'course', 'questions', 'sharedAt'] as const;

/**
 * Query of `GET /quizzes/shared`: search (title, course name or teacher's name), `schoolId` and the order.
 * Without an order: the last shared first.
 */
export class SharedQuizListQueryDto extends FetchDataQueryDto {
  @ApiPropertyOptional({ enum: SHARED_QUIZ_SORT_KEYS })
  @IsOptional()
  @IsString()
  override orderBy?: string = undefined;
}
