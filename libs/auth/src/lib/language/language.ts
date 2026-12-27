/** LOC-001: interface languages (BR-LOC-001.1). */
export const LANGUAGES = ['es', 'en'] as const;

export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'es';

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

/**
 * BR-LOC-001.2: the user's own choice, else the default of their active organization, else Spanish.
 * A stored value that isn't a supported language counts as none.
 */
export function resolveLanguage(own: unknown, organizationDefault: unknown): Language {
  if (isLanguage(own)) return own;
  if (isLanguage(organizationDefault)) return organizationDefault;
  return DEFAULT_LANGUAGE;
}
