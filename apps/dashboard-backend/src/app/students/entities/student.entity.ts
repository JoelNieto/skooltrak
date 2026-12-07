import { User } from '@/auth';
import { $Enums, Prisma } from '@generated/prisma';
import { ClassGroup } from '../../class-groups/entities/class-group.entity';
import { Course } from '../../courses/entities/course.entity';
import { Parent } from '../../parents/entities/parent.entity';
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
    address: string;
    phone: string | null;

    enrollmentStatus: $Enums.EnrollmentStatus;

    bloodType: string;

    allergies: string;

    medicalNotes: string;

    emergencyContactName: string;

    emergencyContactPhone: string;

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
