import type { FormatLanguage } from './formats';

/** An attendance record's status, in the order the screens list them. */
export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'SICK_LEAVE', 'EXCUSED'] as const;
export type AttendanceStatusCode = (typeof ATTENDANCE_STATUSES)[number];

/** LOC-001-S15: the one table of status names, in both languages or it doesn't compile (BR-LOC-001.10). */
export const ATTENDANCE_STATUS_WORDS: Record<FormatLanguage, Record<AttendanceStatusCode, string>> = {
  es: {
    PRESENT: 'Presente',
    ABSENT: 'Ausente',
    LATE: 'Tardanza',
    SICK_LEAVE: 'Permiso médico',
    EXCUSED: 'Excusado',
  },
  en: {
    PRESENT: 'Present',
    ABSENT: 'Absent',
    LATE: 'Late arrival',
    SICK_LEAVE: 'Medical leave',
    EXCUSED: 'Excused',
  },
};

/** The status's name; a code the table doesn't know is shown as it is. */
export function attendanceStatusWord(status: string, language: FormatLanguage): string {
  return ATTENDANCE_STATUS_WORDS[language][status as AttendanceStatusCode] ?? status;
}
