import { REPORT_REASONS } from '@/shared';
import type { DirectT } from './i18n/direct.texts';

/** LOC-001-S12: each listed reason's text. What is sent and stored stays the Spanish label (mobile, past reports). */
const REASON_KEYS = {
  'Lenguaje inapropiado': 'reason.language',
  'Acoso o amenazas': 'reason.harassment',
  'Otro motivo': 'reason.other',
} as const satisfies Record<(typeof REPORT_REASONS)[number], string>;

export const reasonText = (reason: (typeof REPORT_REASONS)[number], t: DirectT): string => t(REASON_KEYS[reason]);

/**
 * A stored reason in the reader's language: `composeReason` writes the listed label, then ": " and the person's
 * own words, which stay as written. Anything else is shown as stored.
 */
export function storedReasonText(stored: string, t: DirectT): string {
  const listed = REPORT_REASONS.find((reason) => stored === reason || stored.startsWith(`${reason}: `));
  return listed ? `${reasonText(listed, t)}${stored.slice(listed.length)}` : stored;
}
