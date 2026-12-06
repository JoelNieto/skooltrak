import { CourseAreaFacet } from './entities/course-facets.entity';

/** Key of the area chip for courses whose subject has no area (ACA-002 BR .7). */
export const OTHER_AREA_KEY = '__other__';

/**
 * ACA-002 BR .7 (mirrors ACA-001 BR .14): one chip per distinct subject area among the courses
 * (trimmed, case-insensitive; the label is the first-seen trimmed form), sorted alphabetically, with
 * "Otras" last for blank or missing areas.
 */
export function areaFacets(areas: (string | null)[]): CourseAreaFacet[] {
  const byKey = new Map<string, CourseAreaFacet>();
  for (const area of areas) {
    const trimmed = area?.trim();
    const key = trimmed ? trimmed.toLocaleLowerCase('es') : OTHER_AREA_KEY;
    const facet = byKey.get(key) ?? { key, label: trimmed || 'Otras', count: 0 };
    facet.count += 1;
    byKey.set(key, facet);
  }
  const named = [...byKey.values()]
    .filter((f) => f.key !== OTHER_AREA_KEY)
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  const other = byKey.get(OTHER_AREA_KEY);
  return [...named, ...(other ? [other] : [])];
}
