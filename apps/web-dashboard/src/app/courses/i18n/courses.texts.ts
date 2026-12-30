import { TextArea } from '../../core/i18n/i18n';
import { coursesEs } from './courses.es';

export const COURSES_TEXTS: TextArea<typeof coursesEs> = {
  name: 'courses',
  es: coursesEs,
  en: () => import('./courses.en').then((m) => m.coursesEn),
};
