import { TransformDateToNoon } from '@/shared';
import { $Enums, Prisma } from '@generated/prisma';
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
}
