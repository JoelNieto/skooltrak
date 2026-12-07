/** The names a study plan and its level (degree) carry; PK is recognised by them. */
export interface PlanNames {
  name?: string | null;
  shortName?: string | null;
  degree?: { name?: string | null; shortName?: string | null } | null;
}

/**
 * `pk`, `pk4`, `pre-k`, `prek`, `pre kinder`, `Pre-Kínder`, and `Kínder` / `Kinder` as a word. A longer word
 * that merely starts with it (`Kinderland Academy`) is not PK.
 */
const PK_PATTERN = /\b(pk\d*|pre[\s-]?k(inder)?|kinder)\b/;

function normalized(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * Whether a study plan is a PK level (PPL-002 BR .3). The schema has no level kind: `StudyPlan.level` is
 * just the grade number (Kínder and 1.º can share 0 or 1 by school), so PK is read from the names of the
 * plan and of its degree ("Pre-Kínder", "PK").
 */
export function isPkPlan(plan: PlanNames | null | undefined): boolean {
  if (!plan) return false;
  const names = [plan.name, plan.shortName, plan.degree?.name, plan.degree?.shortName];
  return names.some((name) => !!name && PK_PATTERN.test(normalized(name)));
}
