import { TransformDateToNoon } from '@/shared';
import { $Enums, Prisma } from '@generated/prisma';
import { ApiHideProperty } from '@nestjs/swagger';
import { Equals } from 'class-validator';
type CreateTeacherInputType = Omit<Prisma.TeacherUncheckedCreateInput, 'userId'> & {
  email: string;
};

/**
 * The admin form's fields. `documentId`, `birthDate`, `address`, `phoneNumber` and `personalEmail` are
 * stored in the teacher's `TeacherPrivate` record (PPL-003 BR .5); the service splits them.
 */
export class CreateTeacherInput implements CreateTeacherInputType {
    firstName: string;
    middleName: string;
    fatherName: string;
    motherName: string;
    documentId: string;
    organizationId: string;
  @TransformDateToNoon()
    birthDate: Date;

    address?: string;

    about?: string;

    phoneNumber?: string;

    personalEmail?: string;
    gender: $Enums.Gender;
    email: string;
    teacherSince?: number;
    memberSince?: Date;

  /** Not accepted: a new teacher always starts with it off, and only the teacher changes it (PPL-003 BR .6). */
  @ApiHideProperty()
  @Equals(undefined, { message: 'shareBirthday no se acepta al crear un docente' })
    shareBirthday?: never;
}
