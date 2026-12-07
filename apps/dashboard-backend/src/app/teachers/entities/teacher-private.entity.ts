import { Prisma } from '@generated/prisma';

/** A teacher's personal details (PPL-003 BR .5): returned only to HR, the teacher and `VIEW_STAFF_PRIVATE` holders. */
export class TeacherPrivate implements Prisma.TeacherPrivateGetPayload<{ include: undefined }> {
  teacherId: string;
  documentId: string;
  birthDate: Date;
  address: string;
  phoneNumber: string;
  personalEmail: string;
  /** The teacher shows the birthday (day and month, never the year) to colleagues. */
  shareBirthday: boolean;
  createdAt: Date;
  updatedAt: Date;
}
