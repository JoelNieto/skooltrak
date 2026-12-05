import { contentColorFor, isValidHex, MySchool, schoolRamp } from '@/shared';
import { DOCUMENT, inject, Injectable } from '@angular/core';

const PRIMARY_VARS = [
  '--app-school-primary',
  '--app-school-primary-content',
  '--app-school-primary-dark',
  '--app-school-primary-dark-content',
  '--app-school-deep',
  '--app-school-deep-content',
] as const;
const BRAND_ATTR = 'data-school-brand';

/**
 * FR-MOB-001.7: the active school's theme colours, applied the same way as the web app
 * (web-dashboard core/school-theme.service.ts): styles.css switches `--color-primary` to the school
 * colour, or its readable dark variant on the dark theme. A school without colours keeps the
 * Skooltrak theme.
 */
@Injectable({ providedIn: 'root' })
export class SchoolBranding {
  readonly #document = inject(DOCUMENT);

  apply(school: Pick<MySchool, 'primaryColor' | 'secondaryColor' | 'tertiaryColor'> | null): void {
    const root = this.#document.documentElement;
    const primary = isValidHex(school?.primaryColor) ? school.primaryColor : null;
    if (primary) {
      const ramp = schoolRamp(primary);
      root.style.setProperty('--app-school-primary', ramp.action);
      root.style.setProperty('--app-school-primary-content', ramp.actionContent);
      root.style.setProperty('--app-school-primary-dark', ramp.actionDark);
      root.style.setProperty('--app-school-primary-dark-content', ramp.actionDarkContent);
      root.style.setProperty('--app-school-deep', ramp.deep);
      root.style.setProperty('--app-school-deep-content', ramp.deepContent);
      root.setAttribute(BRAND_ATTR, '');
    } else {
      for (const name of PRIMARY_VARS) root.style.removeProperty(name);
      root.removeAttribute(BRAND_ATTR);
    }
    this.#pair(root, '--color-secondary', isValidHex(school?.secondaryColor) ? school.secondaryColor : null);
    this.#pair(root, '--color-accent', isValidHex(school?.tertiaryColor) ? school.tertiaryColor : null);
  }

  clear(): void {
    this.apply(null);
  }

  #pair(root: HTMLElement, name: string, color: string | null): void {
    if (color) {
      root.style.setProperty(name, color);
      root.style.setProperty(`${name}-content`, contentColorFor(color));
    } else {
      root.style.removeProperty(name);
      root.style.removeProperty(`${name}-content`);
    }
  }
}
