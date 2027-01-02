import type { ErrorNamespace } from './types';

/** Who a file is shared with (LOC-001-S16). */
export const FILE_ERRORS = {
  shareUserNotFound: {
    es: 'No se encontró ese usuario en tu organización',
    en: 'That user wasn’t found in your organization',
  },
  shareSchoolNotFound: {
    es: 'No se encontró esa escuela en tu organización',
    en: 'That school wasn’t found in your organization',
  },
  shareGroupNotFound: {
    es: 'No se encontró ese grupo en tu organización',
    en: 'That group wasn’t found in your organization',
  },
} satisfies ErrorNamespace;
