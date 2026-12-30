import { TextArea } from '../../core/i18n/i18n';
import { quizzesEs } from './quizzes.es';

export const QUIZZES_TEXTS: TextArea<typeof quizzesEs> = {
  name: 'quizzes',
  es: quizzesEs,
  en: () => import('./quizzes.en').then((m) => m.quizzesEn),
};
