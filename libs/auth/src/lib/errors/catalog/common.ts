import type { ErrorNamespace } from './types';

export const COMMON_ERRORS = {
  internal: { es: 'Error interno del servidor', en: 'Internal server error' },
  bodyInvalid: { es: 'Los datos enviados no son válidos.', en: "The data sent isn't valid." },
  fieldInvalid: { es: 'El campo «{{ field }}» no es válido.', en: 'The field “{{ field }}” isn\'t valid.' },
  fileKeyInvalid: { es: 'El archivo no es válido. Súbelo de nuevo.', en: "The file isn't valid. Upload it again." },
  timezoneInvalid: { es: 'Zona horaria inválida', en: 'That time zone isn’t valid' },
} satisfies ErrorNamespace;
