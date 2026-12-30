import { TextArea } from '../../core/i18n/i18n';
import { familyEs } from './family.es';

export const FAMILY_TEXTS: TextArea<typeof familyEs> = {
  name: 'family',
  es: familyEs,
  en: () => import('./family.en').then((m) => m.familyEn),
};
