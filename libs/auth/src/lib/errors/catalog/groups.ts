import type { ErrorNamespace } from './types';

/** Class groups, their habit criteria and habit evaluations (LOC-001-S16). */
export const GROUP_ERRORS = {
  notFound: { es: 'Grupo no encontrado', en: 'Group not found' },
  planMismatch: {
    es: 'El plan de estudio no pertenece a la escuela del grupo',
    en: 'The study plan isn’t part of the group’s school',
  },
  teacherMismatch: {
    es: 'El docente no pertenece a tu organización',
    en: 'The teacher doesn’t belong to your organization',
  },

  // A school's habit criteria
  habitNotFound: { es: 'Hábito no encontrado', en: 'Habit not found' },
  habitNameRequired: { es: 'El nombre del hábito es obligatorio', en: 'The habit needs a name' },
  habitNameTaken: {
    es: 'Ya existe un hábito con ese nombre en el colegio',
    en: 'The school already has a habit with that name',
  },
  habitsAlreadyCustom: { es: 'El colegio ya usa hábitos propios', en: 'The school already uses its own habits' },
  habitInUse: {
    es: 'El hábito tiene evaluaciones; desactívalo en lugar de eliminarlo',
    en: 'This habit has evaluations. Deactivate it instead of deleting it',
  },
  habitRestoreInUse: {
    es: 'Hay evaluaciones en hábitos propios sin un hábito global con el mismo nombre; no se puede volver a los globales',
    en: 'Some of the school’s own habits have evaluations and no global habit with the same name, so you can’t go back to the global ones',
  },
  habitNotForSchool: { es: 'El hábito no corresponde al colegio', en: 'The habit isn’t one the school uses' },

  // Habit evaluations
  evaluationDenied: {
    es: 'No tienes permiso para gestionar las evaluaciones de hábitos de este grupo',
    en: 'You don’t have permission to manage habit evaluations for this group',
  },
  evaluatorNotTeacher: {
    es: 'No se encontró un docente para este usuario',
    en: 'No teacher record was found for this user',
  },
  evaluationNotFound: { es: 'Evaluación de hábitos no encontrada', en: 'Habit evaluation not found' },
} satisfies ErrorNamespace;
