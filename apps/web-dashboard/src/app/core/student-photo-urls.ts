import { HttpClient } from '@angular/common/http';
import { computed, inject, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';

/**
 * Official photo URLs of the students a list shows, by student id (PPL-001 FR .9). One batch call
 * per list: the server returns only the photos this caller may see, so a missing id means initials.
 * Call from an injection context (a field initialiser).
 */
export function studentPhotoUrls(ids: () => readonly string[]): Signal<Record<string, string>> {
  const http = inject(HttpClient);
  const photos = rxResource({
    params: () => {
      const unique = [...new Set(ids().filter(Boolean))];
      return unique.length ? unique : undefined;
    },
    stream: ({ params }) =>
      http
        .post<Record<string, string>>('/api/v1/students/photo-urls', { studentIds: params })
        .pipe(catchError(() => of({} as Record<string, string>))),
  });
  return computed(() => (photos.hasValue() ? photos.value() : {}));
}
