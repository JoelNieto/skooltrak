import type { ErrorNamespace } from './types';

/** Assignments, hand-ins, quizzes and a student’s attendance (LOC-001-S10). */
export const WORK_ERRORS = {
  assignmentsDenied: { es: 'No tienes acceso a estas asignaciones', en: 'You don’t have access to these assignments' },
  assignmentNotFound: { es: 'Asignación no encontrada', en: 'Assignment not found' },
  handInStudentsOnly: {
    es: 'Solo los estudiantes pueden entregar asignaciones',
    en: 'Only students can hand in assignments',
  },
  notHandedInOnline: {
    es: 'La asignación no existe o no se entrega en línea',
    en: 'The assignment doesn’t exist or isn’t handed in online',
  },
  notEnrolled: { es: 'No tienes matrícula en este curso', en: 'You’re not enrolled in this course' },
  deleteStudentsOnly: {
    es: 'Solo los estudiantes pueden eliminar sus entregas',
    en: 'Only students can delete their submissions',
  },
  fileNotFound: { es: 'Archivo no encontrado', en: 'File not found' },
  fileDenied: { es: 'No tienes acceso a este archivo', en: 'You don’t have access to this file' },
  submissionsStaffOnly: {
    es: 'Solo docentes y administradores pueden ver todas las entregas',
    en: 'Only teachers and administrators can view all submissions',
  },
  reviewTeacherOnly: {
    es: 'Solo el docente del curso puede revisar esta entrega',
    en: 'Only the course’s teacher can review this submission',
  },
  uploadsUnavailable: {
    es: 'No se pueden recibir archivos en este momento',
    en: 'Files can’t be received right now',
  },
  quizNotFound: { es: 'Quiz no encontrado', en: 'Quiz not found' },
  quizAnsweredDelete: {
    es: 'Este quiz ya tiene respuestas; no se puede eliminar',
    en: 'This quiz already has answers, so it can’t be deleted',
  },
  quizAnsweredChange: {
    es: 'Un estudiante ya comenzó este quiz; ya no puedes cambiar las preguntas',
    en: 'A student has already started this quiz, so you can’t change the questions',
  },
  quizItemUnknown: {
    es: 'Una pregunta u opción está repetida o no es de este quiz',
    en: 'A question or option is repeated or isn’t part of this quiz',
  },
  quizTrueFalseOptions: {
    es: 'Una pregunta de verdadero o falso solo tiene esas dos opciones',
    en: 'A true or false question only has those two options',
  },
  courseAttendanceDenied: {
    es: 'No tienes acceso a la asistencia de este curso',
    en: 'You don’t have access to this course’s attendance',
  },
  studentAttendanceDenied: {
    es: 'No puedes ver la asistencia de este estudiante',
    en: 'You can’t view this student’s attendance',
  },
} satisfies ErrorNamespace;
