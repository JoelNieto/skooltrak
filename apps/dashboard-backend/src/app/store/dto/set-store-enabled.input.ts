import { IsBoolean } from 'class-validator';

export class SetStoreEnabledInput {
  @IsBoolean()
  enabled: boolean;
}
