import { FetchDataQueryDto } from '@/api-contracts';
import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class FetchCourseFilesInput extends FetchDataQueryDto {
  @ApiProperty({ description: 'Course whose files to list' })
  @IsString()
  courseId!: string;
}
