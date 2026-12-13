import { catchError, forkJoin, map, Observable, of } from 'rxjs';
import { StoreApiService } from '../store-api.service';

/** What the printed pages (STO-001-S18) put at the top: the store's name and the school's logo, when it has one. */
export type StorePrintHeader = { storeName: string; logoUrl: string | null };

/**
 * The store's settings (name; 403 means this isn't the caller's store) plus the logo from Tiendas. The logo is
 * a nicety: if Tiendas can't answer, the page prints without it.
 */
export function loadStorePrintHeader(api: StoreApiService, schoolId: string): Observable<StorePrintHeader> {
  return forkJoin({
    settings: api.storeSettings(schoolId),
    schools: api.manageStoreSchools().pipe(catchError(() => of([]))),
  }).pipe(
    map(({ settings, schools }) => ({
      storeName: settings.name || settings.schoolName,
      logoUrl: schools.find((s) => s.schoolId === schoolId)?.logoUrl ?? null,
    })),
  );
}
