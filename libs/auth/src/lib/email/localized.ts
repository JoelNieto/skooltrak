import type { Language } from '../language/language';
import { Copy } from './html';
import { EmailContent, renderEmail, RenderedEmail } from './render-email';

/** The words of one email in one language. */
export interface Words {
  subject: string;
  preheader: string;
  /** Small pill above the heading. */
  badge?: string;
  heading: Copy;
  paragraphs: Copy[];
  button?: string;
  box?: Copy;
  details?: EmailContent['details'];
  after?: Copy[];
  reason: Copy;
}

/**
 * Renders the email in one language. Both are required: the English one has to say everything the Spanish
 * one does.
 */
export function localized<W extends Words>(
  language: Language = 'es',
  { url, ...layout }: { url?: string; fallbackLink?: boolean; school?: string | null; codes?: EmailContent['codes'] },
  words: { es: () => W; en: () => NoInfer<W> },
): RenderedEmail {
  const { button, ...copy }: Words = words[language]();
  return renderEmail({ ...copy, ...layout, language, ...(button && url ? { cta: { label: button, url } } : {}) });
}
