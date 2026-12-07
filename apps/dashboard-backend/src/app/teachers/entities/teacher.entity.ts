import { User } from '@/auth';
import { $Enums, Prisma } from '@generated/prisma';
import { ClassGroup } from '../../class-groups/entities/class-group.entity';
import { Course } from '../../courses/entities/course.entity';
import { Subject } from '../../subjects/entities/subject.entity';
import { TeacherEducation } from './teacher-education.entity';
import { TeacherPrivate } from './teacher-private.entity';

export class Teacher
  implements
    Prisma.TeacherGetPayload<{
      include: { user: true; courses: true; classGroups: true; subjects: true };
    }>
{
    id: string;
    firstName: string;
    middleName: string | null;
    fatherName: string;
    motherName: string | null;
    organizationId: string;
    gender: $Enums.Gender;
    userId: string | null;
    courses: Course[];

    classGroups: ClassGroup[];

    subjects: Subject[];

    title: string | null;
    /** Admins, the teacher and colleagues only; never family (PPL-003 FR .7). */
    employeeCode: string | null;
    bio: string;
    teacherSince: number | null;
    hiredAt: Date | null;
    education?: TeacherEducation[];
    /** COM-004-S07: parents may start conversations; horario de atención. */
    acceptsParentMessages: boolean;
    officeHours: string | null;
    photoKey: string | null;
    photoUpdatedAt: Date | null;
    user: User | null;
    /** Only on the profile of a caller who may read it (PPL-003 BR .5); never in lists. */
    private?: TeacherPrivate;
    createdAt: Date;
    updatedAt: Date;
}
