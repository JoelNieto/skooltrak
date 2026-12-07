import { HttpClient } from '@angular/common/http';
import { computed, inject, Service } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import Auth from '../auth/auth';

/**
 * The id of the caller's own teacher profile (`GET /teachers/me`, which now returns the whole own profile; only
 * `id` is read here), looked up once per session and cached. `null` when the user has none (404), so the "Mi perfil docente" links stay hidden.
 */
@Service()
export class OwnTeacher {
  readonly #http = inject(HttpClient);
  readonly #auth = inject(Auth);

  readonly #resource = rxResource({
    params: () => {
      const id = this.#auth.user()?.id;
      // Families never have a teacher profile: don't ask.
      return id && !this.#auth.isParent() && !this.#auth.isStudent() ? { id } : undefined;
    },
    stream: () =>
      this.#http.get<{ id: string }>('/api/v1/teachers/me').pipe(
        map((r) => r.id),
        catchError(() => of(null)),
      ),
  });

  /** The teacher id, or `null` while loading or when the user has no teacher profile. */
  readonly id = computed(() => (this.#resource.hasValue() ? (this.#resource.value() ?? null) : null));
  readonly link = computed(() => {
    const id = this.id();
    return id ? ['/teachers', id] : null;
  });
  /** The teacher's own form (PPL-003-S04): where the account menu's *Mi perfil docente* goes. `null` without a teacher profile. */
  readonly formLink = computed(() => (this.id() ? ['/profile/teacher'] : null));
}
