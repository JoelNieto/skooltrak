import { AreaT, TextArea } from '../../core/i18n/i18n';
import { courseEs } from './course.es';

export type CourseT = AreaT<typeof courseEs>;

export const COURSE_TEXTS: TextArea<typeof courseEs> = {
  name: 'course',
  es: courseEs,
  en: () => import('./course.en').then((m) => m.courseEn),
};
