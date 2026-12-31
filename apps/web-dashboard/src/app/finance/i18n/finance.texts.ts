import { AreaT, TextArea } from '../../core/i18n/i18n';
import { financeEs } from './finance.es';

export type FinanceT = AreaT<typeof financeEs>;

export const FINANCE_TEXTS: TextArea<typeof financeEs> = {
  name: 'finance',
  es: financeEs,
  en: () => import('./finance.en').then((m) => m.financeEn),
};
