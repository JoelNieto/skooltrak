import { HttpParams } from '@angular/common/http';

/** Mirrors backend `FetchDataQueryDto` for list endpoints. */
export type FetchQueryParams = Partial<{
  skip: number;
  take: number;
  page: number;
  pageSize: number;
  orderBy: string | null;
  orderDirection: 'asc' | 'desc' | null;
  schoolId: string;
  organizationId: string;
  search: string | null;
  studyPlanId: string;
  teacherId: string;
  courseId: string;
  degreeId: string;
  year: number;
  status: string;
  chargeType: string;
  studentId: string;
  reference: string;
  description: string;
  reloadToken?: number;
}>;

export function toFetchQueryParams(q: FetchQueryParams): HttpParams {
  let p = new HttpParams();
  for (const [key, value] of Object.entries(q)) {
    if (value === undefined || value === null || value === '') continue;
    p = p.set(key, String(value));
  }
  return p;
}

/** A list endpoint's own filters beside the shared ones (`overdue`, `method`…); empty values are left out. */
type ExtraParams = Record<string, string | number | boolean | null | undefined>;

/**
 * Plain query map for `httpResource({ params })`. Lists spread a tableQuery's params and add their
 * filters: `toFetchQueryRecord({ ...this.query.params(), schoolId, status: this.query.filters.status() })`.
 * Empty strings, null, undefined and false are dropped, so an "off" filter sends nothing.
 */
export function toFetchQueryRecord(q: FetchQueryParams & ExtraParams): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [key, value] of Object.entries(q)) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    record[key] = String(value);
  }
  return record;
}
