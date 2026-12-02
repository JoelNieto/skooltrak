import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const PLATFORMS = ['IOS', 'ANDROID'] as const;
const ENVIRONMENTS = ['production', 'staging', 'dev', 'local'] as const;

/** `POST /v1/me/devices` (FR-MOB-002.2). */
export class RegisterDeviceInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  token!: string;

  @IsIn(PLATFORMS, { message: 'platform debe ser IOS o ANDROID' })
  platform!: (typeof PLATFORMS)[number];

  @IsIn(ENVIRONMENTS)
  environment!: (typeof ENVIRONMENTS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  locale?: string;
}
