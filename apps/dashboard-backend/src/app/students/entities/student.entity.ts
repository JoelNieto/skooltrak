import { User } from '@/auth';
import { $Enums, Prisma } from '@generated/prisma';
import { ClassGroup } from '../../class-groups/entities/class-group.entity';
import { Course } from '../../courses/entities/course.entity';
import { Parent } from '../../parents/entities/parent.entity';
import { EmergencyContact } from './emergency-contact.entity';
import { StudentProfileHealth } from './student-health.entity';
import { StudentGrade } from '../../student-grades/entities/student-grade.entity';

export class StudentSubmissionFile {
    id: string;

    name: string;

    mimeType: string;

    size: number;
}

export class StudentAssignmentSubmission {
    id: string;

    submittedAt: Date;

    file: StudentSubmissionFile;
}

/** A sibling in the Familia section: a student of the same household the caller could open. */
export class StudentSibling {
    id: string;
    name: string;
    school: { id: string; name: string };
    group: { id: string; name: string } | null;
}

export class StudentHousehold {
    id: string;
    name: string;
    address: string;
    phone: string;
    /** *Revisar dirección*; only sent to rows that may edit the household. */
    addressNeedsReview?: boolean;
    siblings: StudentSibling[];
}

export class Student
  implements
    Prisma.StudentGetPayload<{
      include: {
        classGroup: true;
        user: true;
        studentGrades: true;
        parents: true;
      };
    }>
{
    id: string;
    firstName: string;
    middleName: string | null;
    fatherName: string;
    motherName: string | null;
    preferredName: string | null;
    /** `ALU-{year}-{sequence}`: generated on create, never edited (PPL-002 BR .1). */
    studentCode: string;
    enrolledAt: Date | null;
    documentId: string;
    enrollmentCode: string | null;
    enrollmentCodeGeneratedAt: Date | null;
    /** Storage key of the official photo; never sent to clients (see `hasPhoto`). */
    photoKey: string | null;
    photoUpdatedAt: Date | null;
    organizationId: string;
    schoolId: string;
    classGroupId: string | null;
    classGroup: ClassGroup | null;
    birthDate: Date;
    gender: $Enums.Gender;
    /** @deprecated The address is the household's (PPL-002 BR .4); no longer read or written. The column goes in a later migration. */
    address: string;
    phone: string | null;
    householdId: string;
    /** The family's address and home phone with the siblings the caller may open; absent for rows without the household section (PPL-002 FR .9). */
    household?: StudentHousehold;

    enrollmentStatus: $Enums.EnrollmentStatus;

    /** Learning supports (PPL-002 FR .12); absent from responses for rows without `view` or `edit`. */
    accommodations: string;

    /** @deprecated Replaced by the structured health record (`health`); no longer read or written. The column goes in a later migration (PPL-002-S04). */
    bloodType: string;

    /** @deprecated See `bloodType`. */
    allergies: string;

    /** @deprecated See `bloodType`. */
    medicalNotes: string;

    /** @deprecated Replaced by `emergencyContacts`; no longer read or written. The column goes in a later migration (PPL-002 §5). */
    emergencyContactName: string;

    /** @deprecated See `emergencyContactName`. */
    emergencyContactPhone: string;

    /** Present when the caller's row reads emergency contacts (admin, staff, teacher, guardian); ordered by priority. */
    emergencyContacts?: EmergencyContact[];

    /** Classroom alerts, plus the full record for rows with full health access (PPL-002 FR .11, BR .7); absent without health access. */
    health?: StudentProfileHealth;

    studentGrades: StudentGrade[];

    assignmentSubmissions: StudentAssignmentSubmission[];

    user: User;
    userId: string;
    /** Active roster entries (ACA-001 BR .15), as courses. */
    courses: Course[];

    parents: Parent[];

    createdAt: Date;
    updatedAt: Date;
}
