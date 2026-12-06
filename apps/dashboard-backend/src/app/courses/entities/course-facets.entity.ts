/** `GET /v1/courses/facets` (ACA-002-S02): the counts behind the area and "Necesitan atención" chips. */

export class CourseAreaFacet {
  /** The `area` filter value; '__other__' for subjects without an area. */
  key: string;
  label: string;
  count: number;
}

export class CourseNeedsFacet {
  noTeacher: number;
  noStudents: number;
  noSchedule: number;
}

export class CourseFacets {
  areas: CourseAreaFacet[];
  needs: CourseNeedsFacet;
}
