import { TextArea } from '../../core/i18n/i18n';
import { groupsEs } from './groups.es';

export const GROUPS_TEXTS: TextArea<typeof groupsEs> = {
  name: 'groups',
  es: groupsEs,
  en: () => import('./groups.en').then((m) => m.groupsEn),
};
