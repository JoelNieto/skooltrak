import type { ErrorNamespace } from './types';

/** Attendance and the teacher's home (LOC-001-S15). Access refusals are in `work` and `access`. */
export const ATTENDANCE_ERRORS = {
  courseRequired: { es: 'Falta indicar el curso', en: 'A course is required' },
  recordsNotEnrolled: {
    es: 'Hay estudiantes que no pertenecen a este curso y grupo',
    en: 'Some students aren’t in this course and group',
  },
  noTeacherProfile: {
    es: 'No tienes un perfil de docente en esta organización',
    en: 'You don’t have a teacher profile in this organization',
  },
  sessionExists: {
    es: 'Ya se tomó la asistencia de este curso y grupo en esa fecha',
    en: 'Attendance for this course and group was already taken on that date',
  },
  sessionNotFound: { es: 'Asistencia no encontrada', en: 'Attendance not found' },
  recordNotFound: { es: 'Registro de asistencia no encontrado', en: 'Attendance record not found' },
} satisfies ErrorNamespace;
