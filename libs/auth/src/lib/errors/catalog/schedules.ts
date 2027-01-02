import type { ErrorNamespace } from './types';

/** A group's weekly schedule (LOC-001-S16). `day`, `start` and `end` are written in the answer's language. */
export const SCHEDULE_ERRORS = {
  notFound: { es: 'Horario no encontrado', en: 'Schedule not found' },
  groupDenied: {
    es: 'No tienes acceso al horario de este grupo',
    en: 'You don’t have access to this group’s schedule',
  },
  courseMismatch: {
    es: 'El curso no pertenece a la escuela del grupo',
    en: 'The course isn’t part of the group’s school',
  },
  invalidRange: {
    es: 'La hora de fin debe ser posterior a la de inicio (formato HH:mm)',
    en: 'The end time must be later than the start time (HH:mm format)',
  },
  groupClash: {
    es: '{{ group }} ya tiene {{ course }} el {{ day }} de {{ start }} a {{ end }}',
    en: '{{ group }} already has {{ course }} on {{ day }} from {{ start }} to {{ end }}',
  },
  teacherClash: {
    es: '{{ teacher }} ya tiene clase con {{ group }} el {{ day }} de {{ start }} a {{ end }}',
    en: '{{ teacher }} already has a class with {{ group }} on {{ day }} from {{ start }} to {{ end }}',
  },
  /** Stands for a teacher whose name isn’t known. */
  theTeacher: { es: 'El docente', en: 'The teacher' },
} satisfies ErrorNamespace;
