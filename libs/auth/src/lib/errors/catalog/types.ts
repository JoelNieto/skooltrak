import type { Language } from '../../language/language';

/** One text in every supported language; `{{ x }}` marks a parameter. */
export type ErrorTexts = Readonly<Record<Language, string>>;

/** The keys of one area. A key without both languages doesn't compile (BR-LOC-001.10). */
export type ErrorNamespace = Readonly<Record<string, ErrorTexts>>;
