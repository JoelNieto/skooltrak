import { HttpClient } from '@angular/common/http';
import { computed, inject, Service } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import Auth from '../auth/auth';

/**
 * The id of the caller's own student record (`GET /students/me`), looked up once per session and
 * cached, for the "Mi perfil" link to the student profile (PPL-002 §7). Only students ask; `null` for
 * everyone else and while loading.
 */
@Service()
export class OwnStudent {
  readonly #http = inject(HttpClient);
  readonly #auth = inject(Auth);

  readonly #resource = rxResource({
    params: () => {
      const id = this.#auth.user()?.id;
      return id && this.#auth.isStudent() ? { id } : undefined;
    },
    stream: () =>
      this.#http.get<{ id: string }>('/api/v1/students/me').pipe(
        map((r) => r.id),
        catchError(() => of(null)),
      ),
  });

  /** The student id, or `null` while loading or when the user has no student record. */
  readonly id = computed(() => (this.#resource.hasValue() ? (this.#resource.value() ?? null) : null));
  readonly link = computed(() => {
    const id = this.id();
    return id ? ['/students', id] : null;
  });
}
