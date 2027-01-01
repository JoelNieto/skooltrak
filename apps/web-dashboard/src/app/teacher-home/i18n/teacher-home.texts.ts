import { AreaT, TextArea } from '../../core/i18n/i18n';
import { teacherHomeEs } from './teacher-home.es';

export type TeacherHomeT = AreaT<typeof teacherHomeEs>;

export const TEACHER_HOME_TEXTS: TextArea<typeof teacherHomeEs> = {
  name: 'teacherHome',
  es: teacherHomeEs,
  en: () => import('./teacher-home.en').then((m) => m.teacherHomeEn),
};
