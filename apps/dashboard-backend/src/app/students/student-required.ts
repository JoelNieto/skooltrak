import { BadRequestException } from '@nestjs/common';

/** The student fields BR-PPL-002.2 requires on save, in the order the form shows them. */
export const REQUIRED_STUDENT_FIELDS = ['firstName', 'fatherName', 'documentId', 'birthDate', 'gender', 'classGroupId', 'householdId'] as const;

export type RequiredStudentField = (typeof REQUIRED_STUDENT_FIELDS)[number];

export const REQUIRED_FIELDS_MESSAGE = 'Faltan campos obligatorios del estudiante';

/** BR-PPL-002.4: a student always belongs to a household. */
export const HOUSEHOLD_REQUIRED_MESSAGE = 'Asigna un hogar al estudiante.';

/** `400` listing `missingFields`; a missing household names itself in the message (BR .4). */
function missingFieldsError(missingFields: string[]): BadRequestException {
  const message = missingFields.includes('householdId') ? HOUSEHOLD_REQUIRED_MESSAGE : REQUIRED_FIELDS_MESSAGE;
  return new BadRequestException({ statusCode: 400, error: 'Bad Request', message, missingFields });
}

/**
 * The required fields a student record leaves empty. The group is not required for a candidate. The study
 * plan is the group's, so it needs no field of its own.  The emergency contact is required on create only (`assertNewStudentComplete`).
 * The household (`householdId`) is required too (BR .4); on create it is the chosen id, or any value when a new household is sent inline.
 */
export function missingStudentFields(
  student: Partial<Record<RequiredStudentField, unknown>> & { enrollmentStatus?: string | null },
): RequiredStudentField[] {
  const candidate = student.enrollmentStatus === 'CANDIDATE';
  return REQUIRED_STUDENT_FIELDS.filter((field) => {
    if (field === 'classGroupId' && candidate) return false;
    const value = student[field];
    return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  });
}

type StudentValues = Partial<Record<RequiredStudentField, unknown>> & { enrollmentStatus?: string | null };

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

/**
 * What an update request leaves invalid (BR-PPL-002.2). Only the fields the request carries are checked: sending
 * one empty is refused, while a field it leaves out isn't, even if the stored record lacks it, so an incomplete
 * legacy record can still be saved. The group goes with the status: a request that touches either checks that
 * pair, using the stored value for the one it doesn't carry. `current` is read lazily, only for that pair.
 */
export async function missingOnUpdate(
  request: StudentValues,
  current: () => Promise<Pick<StudentValues, 'classGroupId' | 'enrollmentStatus'>>,
): Promise<RequiredStudentField[]> {
  const missing: RequiredStudentField[] = REQUIRED_STUDENT_FIELDS.filter(
    (field) => field !== 'classGroupId' && request[field] !== undefined && isBlank(request[field]),
  );
  if (request.classGroupId !== undefined || request.enrollmentStatus !== undefined) {
    const stored = await current();
    const status = request.enrollmentStatus !== undefined ? request.enrollmentStatus : stored.enrollmentStatus;
    const group = request.classGroupId !== undefined ? request.classGroupId : stored.classGroupId;
    if (status !== 'CANDIDATE' && isBlank(group)) missing.push('classGroupId');
  }
  return REQUIRED_STUDENT_FIELDS.filter((field) => missing.includes(field));
}

/** `400` listing `missingFields`, so the form can mark each field and the section that holds it. */
export function assertStudentComplete(student: Parameters<typeof missingStudentFields>[0]): void {
  throwIfMissing(missingStudentFields(student));
}

export function throwIfMissing(missingFields: RequiredStudentField[]): void {
  if (missingFields.length) throw missingFieldsError(missingFields);
}

/**
 * Create only (BR-PPL-002.2): every required field plus one emergency contact. An update validates what it
 * changes, so a record that has no contact yet still saves; the list has its own endpoint.
 */
export function assertNewStudentComplete(student: Parameters<typeof missingStudentFields>[0] & { emergencyContacts?: unknown }): void {
  const { emergencyContacts, ...fields } = student;
  const missingFields: string[] = missingStudentFields(fields);
  if (!Array.isArray(emergencyContacts) || emergencyContacts.length === 0) missingFields.push('emergencyContacts');
  if (missingFields.length) throw missingFieldsError(missingFields);
}
