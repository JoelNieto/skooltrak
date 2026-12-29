import { TextArea } from '../../core/i18n/i18n';
import { noticesEs } from './notices.es';

export const NOTICES_TEXTS: TextArea<typeof noticesEs> = {
  name: 'notices',
  es: noticesEs,
  en: () => import('./notices.en').then((m) => m.noticesEn),
};
