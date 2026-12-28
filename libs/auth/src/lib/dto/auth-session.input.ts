import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString } from 'class-validator';

/** Bodies of the `v1/auth` routes: each value is a non-empty text unless stated otherwise. */
export class LoginInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  email: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class ResetPasswordInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  newPassword: string;
}

export class EmailInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  email: string;
}

export class TokenInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token: string;
}

export class ValidateEmailTokenInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  email: string;
}

export class IssueChildConnectInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  studentId: string;
}

export class ApproveJoinRequestInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  requestId: string;

  @ApiProperty()
  @IsBoolean()
  approve: boolean;
}

export class ThemePreferenceInput {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  themePreference: string;
}
