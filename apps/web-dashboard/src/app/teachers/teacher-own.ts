import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

/** The teacher's own form (PPL-003-S04 FR .10) and the family preview it opens (FR .8). */
export const OWN_PROFILE_ROUTE = '/profile/teacher';
export const OWN_PREVIEW_ROUTE = '/profile/teacher/preview';

/** The banner of the preview. */
export const PREVIEW_BANNER = 'Así te ven las familias';
export const PREVIEW_BACK = 'Volver a mi perfil';
/** Shown in *Con tu familia* instead of courses: a preview has no guardian. */
export const PREVIEW_COURSES_NOTE = 'Las familias ven solo los cursos que das a sus hijos.';

/**
 * Where `/teachers/:id/edit` goes for this caller: their own form when `:id` is their own teacher record (admins and
 * `MANAGE_TEACHERS` holders who are the teacher included, so they get the birthday switch), else nowhere.
 */
export function ownEditRedirect(teacherId: string | null | undefined, ownTeacherId: string | null | undefined): string | null {
  return teacherId && ownTeacherId && teacherId === ownTeacherId ? OWN_PROFILE_ROUTE : null;
}

/**
 * `canActivate` of `/teachers/:id/edit`: asks `GET /teachers/me` (404 for a caller with no teacher record, which just
 * means there is nothing to redirect) and redirects to `/profile/teacher` on one's own record.
 */
export const ownTeacherEditGuard: CanActivateFn = (route) => {
  const router = inject(Router);
  return inject(HttpClient)
    .get<{ id?: string }>('/api/v1/teachers/me')
    .pipe(
      map((me) => {
        const target = ownEditRedirect(route.paramMap.get('id'), me?.id);
        return target ? router.parseUrl(target) : true;
      }),
      catchError(() => of(true)),
    );
};
