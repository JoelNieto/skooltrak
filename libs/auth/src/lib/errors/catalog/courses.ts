import type { ErrorNamespace } from './types';

/** Courses, their roster, appearance and files (LOC-001-S16). */
export const COURSE_ERRORS = {
  denied: { es: 'No tienes acceso a este curso', en: 'You don’t have access to this course' },
  customizeDenied: {
    es: 'Solo el docente del curso o un administrador puede personalizarlo',
    en: 'Only the course’s teacher or an administrator can customize it',
  },
  colorInvalid: { es: 'Color de curso inválido', en: 'That course color isn’t valid' },
  iconInvalid: { es: 'Ícono de curso inválido', en: 'That course icon isn’t valid' },
  coverInvalid: {
    es: 'La portada debe ser una imagen JPEG, PNG o WebP de hasta 2 MB',
    en: 'The cover must be a JPEG, PNG or WebP image of up to 2 MB',
  },
  storageUnavailable: {
    es: 'El almacenamiento de archivos no está configurado',
    en: 'File storage isn’t set up',
  },
  studyPlanNotFound: { es: 'El plan de estudio seleccionado no existe', en: 'The chosen study plan doesn’t exist' },
  subjectNotFound: { es: 'La asignatura seleccionada no existe', en: 'The chosen subject doesn’t exist' },
  teacherNotFound: { es: 'El docente seleccionado no existe', en: 'The chosen teacher doesn’t exist' },
  duplicate: {
    es: 'Ya existe un curso con la asignatura "{{ subject }}" en el plan "{{ plan }}"',
    en: 'There’s already a course for the subject "{{ subject }}" in the plan "{{ plan }}"',
  },
  studentNotEligible: {
    es: 'El estudiante no pertenece a la escuela de este curso',
    en: 'The student isn’t in this course’s school',
  },
  notOnRoster: { es: 'El estudiante no está en este curso', en: 'The student isn’t in this course' },

  // A course's files
  notInOrganization: { es: 'El curso no pertenece a tu organización', en: 'The course doesn’t belong to your organization' },
  fileEditRequired: {
    es: 'Necesitas permiso de edición para compartir este archivo',
    en: 'You need edit access to share this file',
  },
} satisfies ErrorNamespace;
