import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/** `POST /v1/store/manage/schools/:schoolId/managers` (FR-STO-001.8). */
export class AddStoreManagerInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  userId: string;
}
