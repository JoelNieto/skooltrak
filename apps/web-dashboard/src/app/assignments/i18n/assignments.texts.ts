import { TextArea } from '../../core/i18n/i18n';
import { assignmentsEs } from './assignments.es';

export const ASSIGNMENTS_TEXTS: TextArea<typeof assignmentsEs> = {
  name: 'assignments',
  es: assignmentsEs,
  en: () => import('./assignments.en').then((m) => m.assignmentsEn),
};
