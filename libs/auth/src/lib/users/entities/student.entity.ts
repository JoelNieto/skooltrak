import { $Enums, Prisma } from '@generated/prisma';
import { ClassGroupRef } from './class-group-ref.entity';

export class UserStudent
  implements Prisma.StudentGetPayload<{ include: undefined }>
{
    id: string;
    firstName: string;
    middleName: string | null;
    fatherName: string;
    motherName: string | null;
    preferredName: string | null;
    studentCode: string;
    enrolledAt: Date | null;
    documentId: string;
    enrollmentCode: string | null;
    enrollmentCodeGeneratedAt: Date | null;
    photoKey: string | null;
    photoUpdatedAt: Date | null;
    organizationId: string;
    schoolId: string;
    classGroupId: string | null;

    classGroup: ClassGroupRef | null;

    birthDate: Date;
    gender: $Enums.Gender;
    address: string;
    phone: string | null;
    householdId: string;
    enrollmentStatus: $Enums.EnrollmentStatus;
    accommodations: string;
    bloodType: string;
    allergies: string;
    medicalNotes: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    userId: string;
    createdAt: Date;
    updatedAt: Date;
}
