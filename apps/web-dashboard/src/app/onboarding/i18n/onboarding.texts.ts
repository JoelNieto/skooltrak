import { TextArea } from '../../core/i18n/i18n';
import { onboardingEs } from './onboarding.es';

export const ONBOARDING_TEXTS: TextArea<typeof onboardingEs> = {
  name: 'onboarding',
  es: onboardingEs,
  en: () => import('./onboarding.en').then((m) => m.onboardingEn),
};
