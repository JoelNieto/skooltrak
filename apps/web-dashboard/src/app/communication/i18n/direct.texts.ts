import { AreaT, TextArea } from '../../core/i18n/i18n';
import { directEs } from './direct.es';

export type DirectT = AreaT<typeof directEs>;

export const DIRECT_TEXTS: TextArea<typeof directEs> = {
  name: 'direct',
  es: directEs,
  en: () => import('./direct.en').then((m) => m.directEn),
};
