import { $Enums, Prisma } from '@generated/prisma';
export class UserTeacher
  implements Prisma.TeacherGetPayload<{ include: undefined }>
{
  teacherSince: number | null;
  hiredAt: Date | null;
  bio: string;
  title: string | null;
  employeeCode: string | null;
  /** COM-004-S07 */
  acceptsParentMessages: boolean;
  officeHours: string | null;
  photoKey: string | null;
  photoUpdatedAt: Date | null;
    id: string;
    firstName: string;
    middleName: string | null;
    fatherName: string;
    motherName: string | null;
    organizationId: string;
    gender: $Enums.Gender;
    userId: string;
    createdAt: Date;
    updatedAt: Date;
}
