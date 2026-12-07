import { TransformDateToNoon } from '@/shared';
import { Transform, Type } from 'class-transformer';
import { IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { $Enums, Prisma } from '@generated/prisma';
import { HouseholdInput } from '../../households/dto/household.input';
import { EmergencyContactInput } from './emergency-contact.input';
type CreateStudentInputType = Omit<
  Prisma.StudentUncheckedCreateInput,
  'userId' | 'parents' | 'studentCode' | 'address' | 'emergencyContacts' | 'householdId'
> & {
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

    phone?: string | null;

    /** An existing household of the organization (PPL-002 BR .4). Create needs this or `household`; `400` "Asigna un hogar al estudiante." otherwise. */
  @IsOptional()
  @IsString()
    householdId?: string;

    /** A new household to create with the student: a name and an address are required. Ignored when `householdId` is sent. */
  @IsOptional()
  @ValidateNested()
  @Type(() => HouseholdInput)
    household?: HouseholdInput;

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
