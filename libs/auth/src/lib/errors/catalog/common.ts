import type { ErrorNamespace } from './types';

export const COMMON_ERRORS = {
  internal: { es: 'Error interno del servidor', en: 'Internal server error' },
} satisfies ErrorNamespace;
