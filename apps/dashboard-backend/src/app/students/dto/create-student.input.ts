import { TransformDateToNoon } from '@/shared';
import { $Enums, Prisma } from '@generated/prisma';
type CreateStudentInputType = Omit<
  Prisma.StudentUncheckedCreateInput,
  'userId' | 'parents' | 'studentCode' | 'address'
> & {
  /** Moves to the household in PPL-002-S06; until then it is optional. */
  address?: string;
  email?: string;
  parentIds?: string[];
};

export class CreateStudentInput implements CreateStudentInputType {
    firstName: string;

    middleName?: string | null;

    fatherName: string;

    motherName?: string | null;

    /** What the student is called in class and in the app (PPL-002 FR .7). */
    preferredName?: string | null;

    documentId: string;

    organizationId: string;

    schoolId: string;

    classGroupId?: string;

  @TransformDateToNoon()
    birthDate: Date;

    gender: $Enums.Gender;

    address?: string;

    phone?: string | null;

    /** When the student joined the school (PPL-002 FR .8). */
  @TransformDateToNoon()
    enrolledAt?: Date | null;

    email?: string;

    enrollmentStatus?: $Enums.EnrollmentStatus;

    bloodType?: string;

    allergies?: string;

    medicalNotes?: string;

    emergencyContactName?: string;

    emergencyContactPhone?: string;

    parentIds?: string[];
}
