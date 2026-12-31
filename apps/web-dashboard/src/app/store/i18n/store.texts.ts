import { AreaT, TextArea } from '../../core/i18n/i18n';
import { storeEs } from './store.es';

export type StoreT = AreaT<typeof storeEs>;

export const STORE_TEXTS: TextArea<typeof storeEs> = {
  name: 'store',
  es: storeEs,
  en: () => import('./store.en').then((m) => m.storeEn),
};
