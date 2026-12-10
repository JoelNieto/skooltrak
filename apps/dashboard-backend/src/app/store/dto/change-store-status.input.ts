import { $Enums } from '@generated/prisma';
import { IsEnum } from 'class-validator';

export class ChangeStoreStatusInput {
  @IsEnum($Enums.StoreStatus)
  status: $Enums.StoreStatus;
}
