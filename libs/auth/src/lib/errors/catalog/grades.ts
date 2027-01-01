import type { ErrorNamespace } from './types';

/** The gradebook, grades and grading periods (LOC-001-S15). */
export const GRADE_ERRORS = {
  // Who may read or change grades
  writeDenied: { es: 'Solo puedes calificar tus propios cursos', en: 'You can only grade your own courses' },
  unpublishDenied: { es: 'Solo un administrador puede despublicar calificaciones', en: 'Only an administrator can unpublish grades' },
  notEnrolled: { es: 'El estudiante no pertenece a este curso', en: "The student isn't in this course" },
  moveDenied: { es: 'No se puede mover una calificación a otro curso o estudiante', en: "A grade can't be moved to another course or student" },
  bucketMismatch: { es: 'La ponderación no pertenece a este curso', en: "The grade category isn't part of this course" },
  assignmentMismatch: { es: 'La asignación no pertenece a este curso', en: "The assignment isn't part of this course" },
  assignmentTaken: { es: 'Esta asignación ya tiene una calificación', en: 'This assignment already has a grade' },
  publishedNotDeletable: {
    es: 'Esta calificación está publicada: no se puede eliminar. Pide a un administrador que la despublique primero',
    en: 'This grade is published, so it can’t be deleted. Ask an administrator to unpublish it first',
  },
  categoryHasPublished: {
    es: 'Esta categoría tiene calificaciones publicadas: no se puede eliminar',
    en: 'This category has published grades, so it can’t be deleted',
  },

  // Periods
  periodNotForSchool: { es: 'El periodo no corresponde al calendario del colegio', en: "The period isn't part of the school's calendar" },
  periodLocked: { es: 'El periodo {{ period }} ya no admite cambios. Pide a la administración que lo modifique.', en: 'The period {{ period }} no longer takes changes. Ask the administration to make them.' },
  periodClosed: { es: 'El periodo {{ period }} está cerrado', en: 'The period {{ period }} is closed' },

  // The gradebook and its cells
  schoolRequired: { es: 'Falta indicar la escuela', en: 'A school is required' },
  studentAndCourseRequired: { es: 'Faltan el estudiante y el curso', en: 'A student and a course are required' },
  groupInvalid: { es: 'El grupo no tiene estudiantes en este curso', en: 'The group has no students in this course' },
  cellsInvalid: { es: 'Hay valores inválidos; corrígelos antes de guardar', en: "Some values aren't valid. Fix them before saving" },
  metricMissing: { es: 'Escala de notas no configurada', en: "The grading scale isn't set up" },
  columnInvalid: { es: 'La calificación no pertenece a este curso y periodo', en: "The grade isn't part of this course and period" },
  cellRepeated: { es: 'Celda repetida', en: 'Repeated cell' },
  excusedWithScore: { es: 'Una nota exenta no lleva calificación', en: "An excused grade can't have a score" },
  cellsConflict: { es: 'Otra persona cambió estas notas; revisa antes de guardar', en: 'Someone else changed these grades. Review them before saving' },
  reasonRequired: { es: 'Indica el motivo del cambio', en: 'Give the reason for the change' },
  commentTooLong: { es: 'El comentario admite 500 caracteres como máximo', en: 'The comment can be up to 500 characters' },
} satisfies ErrorNamespace;
