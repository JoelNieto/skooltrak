import { isLanguage, Language } from '../language/language';

/**
 * BR-LOC-001.11: the header counts only when it is exactly one supported tag, which is what our apps
 * send. A list such as a browser's own (`en-US,en;q=0.9`) isn't the language on screen.
 */
export function languageFromHeader(header: unknown): Language | null {
  return isLanguage(header) ? header : null;
}
