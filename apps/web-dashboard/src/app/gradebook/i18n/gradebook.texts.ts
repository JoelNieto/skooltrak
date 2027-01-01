import { AreaT, TextArea } from '../../core/i18n/i18n';
import { gradebookEs } from './gradebook.es';

export type GradebookT = AreaT<typeof gradebookEs>;

export const GRADEBOOK_TEXTS: TextArea<typeof gradebookEs> = {
  name: 'gradebook',
  es: gradebookEs,
  en: () => import('./gradebook.en').then((m) => m.gradebookEn),
};
