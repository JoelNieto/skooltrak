import { TextArea } from '../../core/i18n/i18n';
import { filesEs } from './files.es';

export const FILES_TEXTS: TextArea<typeof filesEs> = {
  name: 'files',
  es: filesEs,
  en: () => import('./files.en').then((m) => m.filesEn),
};
