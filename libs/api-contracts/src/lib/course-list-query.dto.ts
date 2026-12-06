import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { FetchDataQueryDto } from './fetch-data-query.dto';

/** Query of the course lists (`GET /courses`, `GET /courses/count`): the shared list query plus the admin filters (ACA-002). */
export class CourseListQueryDto extends FetchDataQueryDto {
  @ApiPropertyOptional({ description: "Only courses whose study plan belongs to this degree (grade)" })
  @IsOptional()
  @IsString()
  override degreeId?: string = undefined;

  @ApiPropertyOptional({ description: 'Only courses of this subject' })
  @IsOptional()
  @IsString()
  subjectId?: string;

  @ApiPropertyOptional({ description: "Only courses taught by this teacher; the literal 'none' lists courses without a teacher" })
  @IsOptional()
  @IsString()
  override teacherId?: string = undefined;

  @ApiPropertyOptional({
    description: "Only courses whose subject is in this area (trimmed, case-insensitive); '__other__' lists those without an area",
  })
  @IsOptional()
  @IsString()
  area?: string;

  @ApiPropertyOptional({
    description: 'Only courses with this setup gap',
    enum: ['no-teacher', 'no-students', 'no-schedule'],
  })
  @IsOptional()
  @IsIn(['no-teacher', 'no-students', 'no-schedule'])
  needs?: 'no-teacher' | 'no-students' | 'no-schedule';
}
