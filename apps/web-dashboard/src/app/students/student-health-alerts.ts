/**
 * How the classroom alerts read (PPL-002 FR .2, .5): *"Alergia severa al maní · Asma leve"*. Plain functions
 * so the strip and the Salud card word them the same way.
 */

import { HealthKind, HealthSeverity, KIND_LABELS, SEVERITY_LABELS } from './student-health-editor';

/** What a classroom row receives of an item (BR .7). */
export interface HealthAlert {
  kind: HealthKind;
  name: string;
  severity: HealthSeverity;
}

/** Feminine nouns that don't end in -a, for "a la leche". */
const FEMININE = new Set(['leche', 'nuez', 'sal', 'miel', 'canela', 'mostaza', 'fresa', 'clara', 'yema']);

/** "a la", "a las", "al" or "a los" for the first word of an allergen, from its ending. */
export function allergenArticle(name: string): string {
  const head = (name.trim().toLowerCase().split(/\s+/)[0] ?? '').normalize('NFC');
  if (head.endsWith('as') || head === 'nueces') return 'a las';
  if (head.endsWith('os') || head.endsWith('es')) return 'a los';
  if (head.endsWith('a') || FEMININE.has(head)) return 'a la';
  return 'al';
}

/** Lower-cases the first letter ("Maní" → "maní"); an acronym or a proper name written in capitals is kept. */
function lowerFirst(text: string): string {
  return /^[A-ZÁÉÍÓÚÑ]{2,}\b/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * One alert as the strip says it: an allergy is "Alergia severa al maní"; a condition is its name and severity,
 * "Asma leve".
 */
export function alertPhrase(alert: HealthAlert): string {
  const name = alert.name.trim();
  const severity = SEVERITY_LABELS[alert.severity].toLowerCase();
  if (alert.kind === 'ALLERGY') return `${KIND_LABELS.ALLERGY} ${severity} ${allergenArticle(name)} ${lowerFirst(name)}`;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${severity}`;
}

/** The whole strip text, alerts joined by " · "; empty when there are none (the strip is absent). */
export function alertStripText(alerts: readonly HealthAlert[] | null | undefined): string {
  return (alerts ?? []).map(alertPhrase).join(' · ');
}

/** The Salud card line of an alert item: "Maní · Alergia · Severa". */
export function itemLine(item: { kind: HealthKind; name: string; severity: HealthSeverity }): string {
  return `${item.name} · ${KIND_LABELS[item.kind]} · ${SEVERITY_LABELS[item.severity]}`;
}

/** Severity to a badge tone: severe reads as danger, moderate as a warning, mild as neutral. */
export function severityTone(severity: HealthSeverity): 'danger' | 'warning' | 'neutral' {
  return severity === 'SEVERA' ? 'danger' : severity === 'MODERADA' ? 'warning' : 'neutral';
}

/**
 * Whether the profile offers *Ver plan de emergencia*: a plan exists and the viewer's health access is `full`
 * or `alerts`, except the student (*decided 2026-12-07*). The server sends `hasEmergencyPlan` only to those.
 */
export function canOpenPlan(health: { hasEmergencyPlan?: boolean } | null | undefined, viewer: string | undefined): boolean {
  return viewer !== 'self' && health?.hasEmergencyPlan === true;
}
