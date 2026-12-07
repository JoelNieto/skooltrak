import { TransformDateToNoon } from '@/shared';
import { $Enums, Prisma } from '@generated/prisma';
import { ApiHideProperty } from '@nestjs/swagger';
import { Equals, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { BIO_LENGTH, BIO_MAX_LENGTH, EMPLOYEE_CODE_LENGTH, EMPLOYEE_CODE_MAX_LENGTH, TEACHER_TITLES, TITLE_INVALID } from '../teacher-form-rules';
type CreateTeacherInputType = Omit<Prisma.TeacherUncheckedCreateInput, 'userId'> & {
  email: string;
};

/**
 * The admin form's fields. `documentId`, `birthDate`, `address`, `phoneNumber` and `personalEmail` are
 * stored in the teacher's `TeacherPrivate` record (PPL-003 BR .5); the service splits them.
 */
export class CreateTeacherInput implements CreateTeacherInputType {
    firstName: string;
    middleName?: string | null;
    fatherName: string;
    motherName?: string | null;
    documentId: string;
    organizationId: string;
  @TransformDateToNoon()
    birthDate: Date;

    address?: string;

  /** *Prof.*, *Lic.*, *Mgtr.*, *Dr.* or *Dra.*; shown before the name (FR .1). */
  @IsOptional()
  @IsIn(TEACHER_TITLES, { message: TITLE_INVALID })
    title?: string | null;

  /** At most 280 characters (BR .1); `400` beyond. */
  @IsOptional()
  @IsString()
  @MaxLength(BIO_MAX_LENGTH, { message: BIO_LENGTH })
    bio?: string;

  /** Unique per organization (BR .3); `409` *Ese código ya está en uso.* when taken. */
  @IsOptional()
  @IsString()
  @MaxLength(EMPLOYEE_CODE_MAX_LENGTH, { message: EMPLOYEE_CODE_LENGTH })
    employeeCode?: string | null;

    phoneNumber?: string;

    personalEmail?: string;
    gender: $Enums.Gender;
    email: string;
    teacherSince?: number;
  /** The hire date. */
  @TransformDateToNoon()
    hiredAt?: Date | null;

  /**
   * The role of the teacher's account: the seeded `TEACHER` role (the default) or a custom role of the
   * organization (BR .4). Any other gets `400`; on an update only Administración may send it (`403`).
   */
  @IsOptional()
  @IsString()
    roleId?: string;

  /** Not accepted: a new teacher always starts with it off, and only the teacher changes it (PPL-003 BR .6). */
  @ApiHideProperty()
  @Equals(undefined, { message: 'shareBirthday no se acepta al crear un docente' })
    shareBirthday?: never;
}
