/**
 * Fields no query returns unless it asks for them (`select` them, or `omit: { field: false }`).
 *
 * - Credentials: password hashes and OAuth tokens. Many queries `include: { user: true }` and send
 *   the result to the client, so these are never part of a default result. Sign-in and password
 *   checks run in Better Auth, which has its own client (`better-auth.ts`) with every field.
 *   Writing them (`data: { password }`) is unaffected.
 * - A student's enrollment code lets a new account link itself as that child's parent, so it must
 *   never ride along in an `include: { student: true }`. Only admins read it, through
 *   `StudentsService` (`MANAGE_STUDENTS`).
 * - Personal details (contact, birth date, medical) of students. Rosters, grades, chats, attendance
 *   and the rest include students everywhere; only their profile pages read these, through
 *   `STUDENT_PERSONAL_DETAILS`. A teacher's live in the `TeacherPrivate` relation (PPL-003 BR .5),
 *   which no query returns unless it selects `private`.
 * - A household's address and home phone (PPL-002-S06): nothing that includes a household returns them; the
 *   household endpoints and the student profile select them for the rows that may read them.
 * - A student's emergency contacts are a relation (`emergencyContacts`), which a query returns only when
 *   it includes it: nothing includes it by default, and only the profile (sections allowing it) selects it.
 *
 * Both `PrismaService`s (this library's and the dashboard backend's) apply it.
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
    phone: true,
  },
  // The family address and home phone of minors: only the household endpoints and the profile select them (PPL-002 BR .4).
  household: { address: true, phone: true },
} as const;
