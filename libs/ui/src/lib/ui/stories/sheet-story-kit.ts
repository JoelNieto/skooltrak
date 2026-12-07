import { schoolRamp } from '@/shared';
import type { Decorator } from '@storybook/angular';

/** The phone every sheet story runs in by default: 390 × 844. */
export const PHONE_VIEWPORTS = {
  phone390: { name: 'Teléfono 390 × 844', styles: { width: '390px', height: '844px' }, type: 'mobile' },
  tablet768: { name: 'Tableta 768 × 1024', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
} as const;
export const PHONE_PARAMETERS = {
  layout: 'fullscreen',
  viewport: { options: PHONE_VIEWPORTS },
};
export const PHONE_GLOBALS = { viewport: { value: 'phone390', isRotated: false } };
export const TABLET_GLOBALS = { viewport: { value: 'tablet768', isRotated: false } };

/** Story args shared by the sheet primitives. */
export interface KitArgs {
  /** The school's action colour as hex; empty keeps the Skooltrak blue. */
  branding: string;
  /** Text at 200 % (WCAG 1.4.4). */
  largeText: boolean;
}
export const KIT_ARG_TYPES = {
  branding: { control: 'color' as const, description: 'Color de acción del colegio (como SchoolBranding)' },
  largeText: { control: 'boolean' as const, description: 'Texto al 200 %' },
};
export const KIT_ARGS: KitArgs = { branding: '', largeText: false };

const BRAND_VARS = [
  '--app-school-primary',
  '--app-school-primary-content',
  '--app-school-primary-dark',
  '--app-school-primary-dark-content',
  '--app-school-deep',
  '--app-school-deep-content',
];

/** Sets the school's action colour on <html> the way the mobile app's SchoolBranding does. */
export function applyBranding(root: HTMLElement, primary: string | null | undefined): void {
  if (primary && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(primary)) {
    const ramp = schoolRamp(primary);
    root.style.setProperty('--app-school-primary', ramp.action);
    root.style.setProperty('--app-school-primary-content', ramp.actionContent);
    root.style.setProperty('--app-school-primary-dark', ramp.actionDark);
    root.style.setProperty('--app-school-primary-dark-content', ramp.actionDarkContent);
    root.style.setProperty('--app-school-deep', ramp.deep);
    root.style.setProperty('--app-school-deep-content', ramp.deepContent);
    root.setAttribute('data-school-brand', '');
  } else {
    for (const name of BRAND_VARS) root.style.removeProperty(name);
    root.removeAttribute('data-school-brand');
  }
}

/** Applies the `branding` arg and the `largeText` arg (200 % root font size) to the story. */
export const withBrandingAndLargeText: Decorator = (story, context) => {
  const root = document.documentElement;
  applyBranding(root, context.args['branding'] as string | undefined);
  root.style.fontSize = context.args['largeText'] ? '200%' : '';
  return story();
};
