import type { ErrorNamespace } from './types';

/** User records and their photos. */
export const USER_ERRORS = {
  imageInvalid: { es: 'La imagen no es válida', en: "The image isn't valid" },
  avatarDenied: { es: 'No tienes acceso a este usuario', en: "You don't have access to this user" },
  photoInvalid: { es: 'La foto debe ser JPG, PNG o WebP de hasta 5 MB.', en: 'The photo must be a JPG, PNG or WebP of up to 5 MB.' },
  photoKeyInvalid: { es: 'La foto no es válida', en: "The photo isn't valid" },
  updateDenied: { es: 'No puedes modificar a este usuario', en: "You can't edit this user" },
  guardianNotFound: { es: 'Acudiente no encontrado', en: 'Guardian not found' },
} satisfies ErrorNamespace;
