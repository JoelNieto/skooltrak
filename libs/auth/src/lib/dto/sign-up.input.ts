import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class SignUpInput {
  @IsNotEmpty()
  @IsString()
  token: string;

  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsNotEmpty()
  @IsString()
  firstName: string;

  @IsNotEmpty()
  @IsString()
  lastName: string;

  @MinLength(8)
  @IsNotEmpty()
  password: string;
}
