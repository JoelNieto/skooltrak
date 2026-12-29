import type { ErrorNamespace } from './types';

/** What a guardian or a student reads on home, courses, progress and schedule (LOC-001-S09). */
export const FAMILY_ERRORS = {
  studentDenied: {
    es: 'No puedes ver la información de este estudiante',
    en: 'You can’t view this student’s information',
  },
  noGuardianProfile: {
    es: 'No tienes un perfil de acudiente en esta organización',
    en: 'You don’t have a guardian profile in this organization',
  },
  noStudentProfile: {
    es: 'No tienes un perfil de estudiante en esta organización',
    en: 'You don’t have a student profile in this organization',
  },
  noSchedule: {
    es: 'No tienes un horario en esta organización',
    en: 'You don’t have a schedule in this organization',
  },
  periodNotFound: { es: 'Periodo no encontrado', en: 'Period not found' },
  periodNotCurrentYear: {
    es: 'El periodo no pertenece al año escolar actual',
    en: 'The period isn’t in the current school year',
  },
  assignmentNotFound: { es: 'Tarea no encontrada', en: 'Assignment not found' },
  submissionNotFound: { es: 'Entrega no encontrada', en: 'Submission not found' },
  weekOutOfYear: { es: 'Semana fuera del año escolar', en: 'The week is outside the school year' },
  weekInvalid: { es: 'Semana inválida', en: 'Invalid week' },
  gradesDenied: { es: 'No puedes ver estas calificaciones', en: 'You can’t view these grades' },
  gradeNotFound: { es: 'Calificación no encontrada', en: 'Grade not found' },
  bucketNotFound: { es: 'Ponderación no encontrada', en: 'Grade category not found' },
} satisfies ErrorNamespace;
