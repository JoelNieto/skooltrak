import { TransformDateToNoon } from '@/shared';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { $Enums, Prisma } from '@generated/prisma';
import { EmergencyContactInput } from './emergency-contact.input';
type CreateStudentInputType = Omit<
  Prisma.StudentUncheckedCreateInput,
  'userId' | 'parents' | 'studentCode' | 'address' | 'emergencyContacts'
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

    /** Ordered by call priority; 1 to 5 contacts, at least one (PPL-002 BR .2, .5). */
    emergencyContacts?: EmergencyContactInput[];

    /** Concrete classroom actions the student needs, at most 2,000 characters; only an admin may write it (PPL-002 FR .12). */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
    accommodations?: string;

    parentIds?: string[];
}
