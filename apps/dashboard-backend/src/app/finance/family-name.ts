import type { Language } from '@/auth';

/**
 * "Familia González Ríos" / "González Ríos family", from the account's first student (LOC-001-S13). The
 * surnames stay as written.
 */
export function familyName(
  student: { fatherName: string; motherName: string | null },
  language: Language = 'es',
): string {
  const surnames = [student.fatherName, student.motherName].filter(Boolean).join(' ');
  return language === 'en' ? `${surnames} family` : `Familia ${surnames}`;
}
