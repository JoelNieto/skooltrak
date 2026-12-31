import { AreaT, TextArea } from '../../core/i18n/i18n';
import { inboxEs } from './inbox.es';

export type InboxT = AreaT<typeof inboxEs>;

export const INBOX_TEXTS: TextArea<typeof inboxEs> = {
  name: 'inbox',
  es: inboxEs,
  en: () => import('./inbox.en').then((m) => m.inboxEn),
};
