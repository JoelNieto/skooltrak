import { PrismaClient } from '@generated/prisma';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

/**
 * Fields no query returns unless it asks for them (`select` them, or `omit: { field: false }`).
 *
 * - Credentials: password hashes and OAuth tokens. Many queries `include: { user: true }` and send
 *   the result to the client, so these must never be part of a default result. Nothing in this
 *   backend reads them; sign-in and password checks run in `libs/auth`, which has its own client.
 *   Writing them (`data: { password }`) is unaffected.
 * - A student's enrollment code lets a new account link itself as that child's parent, so it must
 *   never ride along in an `include: { student: true }`. Only admins read it, through
 *   `StudentsService` (`MANAGE_STUDENTS`).
 * - Personal details (contact, birth date, medical) of students and teachers. Rosters, grades,
 *   chats, attendance and the rest include students and teachers everywhere; only their profile
 *   pages read these, through `STUDENT_PERSONAL_DETAILS` / `TEACHER_PERSONAL_DETAILS`.
 * - A household's address and home phone (PPL-002-S06): nothing that includes a household returns them; the
 *   household endpoints and the student profile select them for the rows that may read them.
 * - A student's emergency contacts are a relation (`emergencyContacts`), which a query returns only when
 *   it includes it: nothing includes it by default, and only the profile (sections allowing it) selects it.
 *   The old `emergencyContactName` / `emergencyContactPhone` columns stay omitted and unused until a later
 *   migration drops them (PPL-002 §5).
 *
 * Applied at runtime only: typing the client with it would ripple through every helper that takes
 * a plain `PrismaClient`. Result types therefore still list these fields; treat them as absent
 * unless the query selected them.
 */
export const OMITTED_BY_DEFAULT = {
  user: { password: true },
  account: { password: true, accessToken: true, refreshToken: true, idToken: true },
  student: {
    enrollmentCode: true,
    enrollmentCodeGeneratedAt: true,
    birthDate: true,
    address: true,
    phone: true,
    bloodType: true,
    allergies: true,
    medicalNotes: true,
    emergencyContactName: true,
    emergencyContactPhone: true,
  },
  teacher: { documentId: true, birthDate: true, address: true, phoneNumber: true, personalEmail: true },
  // The family address and home phone of minors: only the household endpoints and the profile select them (PPL-002 BR .4).
  household: { address: true, phone: true },
} as const;

/** `omit` for a student profile: brings back the personal details omitted by default. */
export const STUDENT_PERSONAL_DETAILS = {
  birthDate: false,
  address: false,
  phone: false,
  bloodType: false,
  allergies: false,
  medicalNotes: false,
} as const;

/** `omit` for a teacher profile: brings back the personal details omitted by default. */
export const TEACHER_PERSONAL_DETAILS = {
  documentId: false,
  birthDate: false,
  address: false,
  phoneNumber: false,
  personalEmail: false,
} as const;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env['DATABASE_URL'],
    });
    super({ adapter, omit: OMITTED_BY_DEFAULT });
  }
  async onModuleInit() {
    // Skip DB when exporting OpenAPI (see tools/generate-openapi-*.ts)
    if (process.env['OPENAPI_EXPORT'] === 'true') {
      return;
    }
    await this.$connect();
  }
}
