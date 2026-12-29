import { TextArea } from '../../core/i18n/i18n';
import { scheduleEs } from './schedule.es';

export const SCHEDULE_TEXTS: TextArea<typeof scheduleEs> = {
  name: 'schedule',
  es: scheduleEs,
  en: () => import('./schedule.en').then((m) => m.scheduleEn),
};
