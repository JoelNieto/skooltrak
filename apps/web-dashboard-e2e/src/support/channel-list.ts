import type { Locator, Page } from '@playwright/test';

/**
 * The channel list's group sections ("Grupos", "Cursos", "Preguntas de asignaciones"), each an
 * accessible region named by its heading. The attention panel (COM-005-S05) links to the same
 * channels from its own regions and sits inside the dashboard's `main` too, so a `main` locator
 * would match it as well.
 */
export const channelGroups = (page: Page): Locator =>
  page.getByRole('region', { name: /^(Grupos|Cursos|Preguntas de asignaciones)$/ });
