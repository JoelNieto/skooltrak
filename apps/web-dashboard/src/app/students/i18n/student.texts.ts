import { TextArea } from '../../core/i18n/i18n';
import { studentEs } from './student.es';

export const STUDENT_TEXTS: TextArea<typeof studentEs> = {
  name: 'student',
  es: studentEs,
  en: () => import('./student.en').then((m) => m.studentEn),
};
