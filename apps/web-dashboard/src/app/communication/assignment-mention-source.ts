import type { MentionableAssignment, MentionContext } from '@/shared';
import { MentionOption, MentionSource } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { computed, inject, signal, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, Subject, switchMap, timer } from 'rxjs';
import Auth from '../auth/auth';
import { I18n, TranslationKey } from '../core/i18n/i18n';

const URL = '/api/v1/assignments/mentionable';
/** ACA-003 FR .8: wait for a pause in typing before asking the API. */
export const MENTION_DEBOUNCE_MS = 200;

/** One `MentionOption` per assignment: the key is what gets inserted into the text. */
export function toMentionOption(a: MentionableAssignment): MentionOption {
  return { id: a.id, insertText: a.key, label: a.key, description: a.title, meta: a.courseName };
}

/**
 * ACA-003-S03 data access for the `#` list of the composers (`uiMentionTrigger`). Each query is
 * debounced 200 ms and the previous request is cancelled. The caller's context (course, child, school)
 * only re-ranks on the server (BR .11). A failed request reads as "nothing matches".
 */
export class AssignmentMentionSource implements MentionSource {
  readonly loading = signal(false);
  readonly options: Signal<readonly MentionOption[]>;

  readonly #queries = new Subject<string | null>();

  constructor(
    http: HttpClient,
    private readonly context: () => MentionContext,
    private readonly t: (key: TranslationKey) => string,
  ) {
    this.options = toSignal(
      this.#queries.pipe(
        switchMap((query) => {
          if (query === null) return of([] as MentionOption[]);
          const { courseId, studentId, schoolId } = this.context();
          const params: Record<string, string> = { search: query };
          if (courseId) params['courseId'] = courseId;
          if (studentId) params['studentId'] = studentId;
          if (schoolId) params['schoolId'] = schoolId;
          return timer(MENTION_DEBOUNCE_MS).pipe(
            switchMap(() => http.get<MentionableAssignment[]>(URL, { params })),
            map((rows) => rows.map(toMentionOption)),
            catchError(() => of([] as MentionOption[])),
          );
        }),
        // Results (or the close) end the loading state.
        map((rows) => {
          this.loading.set(false);
          return rows;
        }),
        startWith([] as MentionOption[]),
      ),
      { requireSync: true },
    );
  }

  /** Read on screen, so they follow a language switch. */
  get hint(): string {
    return this.t('communication.mentions.hint');
  }

  get emptyText(): string {
    return this.t('communication.mentions.empty');
  }

  search(query: string | null): void {
    this.loading.set(query !== null);
    this.#queries.next(query);
  }
}

/**
 * The `#` list for a composer, or `null` when the caller lacks `VIEW_ASSIGNMENTS` (no list, no hint:
 * the API would answer 403). Call in an injection context. `context` is read at each query, so it may
 * follow signals.
 */
export function injectAssignmentMentions(context: () => MentionContext = () => ({})): Signal<MentionSource | null> {
  const auth = inject(Auth);
  const source = new AssignmentMentionSource(inject(HttpClient), context, inject(I18n).t);
  return computed(() => (auth.hasPermission('VIEW_ASSIGNMENTS') ? source : null));
}
