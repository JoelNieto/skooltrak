import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * The current session token, readable synchronously by the HTTP interceptor. `Session` owns the
 * lifecycle (restore, sign-in, sign-out); this holder breaks the Session → HttpClient → interceptor
 * → Session cycle.
 */
@Injectable({ providedIn: 'root' })
export class SessionToken {
  readonly value = signal<string | null>(null);

  /** Emits when the API refused a request that carried a token: the session is gone server-side. */
  readonly rejected = new Subject<void>();
}
