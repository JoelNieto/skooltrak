import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { UiField, UiInput } from '#/ui/field';
import { Icon } from '#/ui/icon';
import { OptionGroup, OptionRow } from '#/ui/option-row';
import { Sheet, SheetFooter } from '#/ui/sheet';
import { Skeleton } from '#/ui/skeleton';
import type { MentionableAssignment, MentionContext } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { afterNextRender, Component, effect, ElementRef, inject, Injector, input, linkedSignal, model, output, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { switchMap, timer } from 'rxjs';

const URL = '/api/v1/assignments/mentionable';
/** ACA-003 FR .8: wait for a pause in typing before asking the API. */
export const MENTION_SHEET_DEBOUNCE_MS = 200;

/**
 * ACA-003-S07, FR-ACA-003.9: the `#` suggestion sheet of the app's message boxes. Opened by
 * `mobMention` when the guardian types `#`; it has its own search field (focused, pre-filled with what
 * was typed after the `#`) because a list under the caret fights the keyboard. Up to 8 assignments
 * come from `GET /v1/assignments/mentionable`, debounced 200 ms, the previous request cancelled; the
 * context (child, or channel course and school) only ranks them (BR .11). Tapping a row emits its
 * bare key and closes; "Cancelar", the backdrop, a swipe down and Cerrar close without picking.
 */
@Component({
  selector: 'mob-mention-sheet',
  imports: [Alert, Button, Icon, OptionGroup, OptionRow, Sheet, SheetFooter, Skeleton, UiField, UiInput],
  host: { class: 'contents' },
  template: `
    <ui-sheet title="Mencionar una tarea" size="fit" [(open)]="open" (closed)="closed.emit()">
      <div class="px-4 pb-2">
        <ui-field label="Buscar una tarea">
          <input
            #search
            uiInput
            type="search"
            autocomplete="off"
            autocapitalize="off"
            enterkeyhint="search"
            placeholder="Título o clave"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
          />
        </ui-field>
      </div>
      @if (results.error()) {
        <div class="px-4 pb-4">
          <div uiAlert tone="danger">
            <ui-icon name="circle-alert" />
            <span>No se pudieron cargar las tareas.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="results.reload()">Reintentar</button>
          </div>
        </div>
      } @else if (results.isLoading()) {
        <div class="flex flex-col gap-3 px-4 pb-6" role="status" aria-busy="true" aria-label="Buscando tareas" data-testid="mention-loading">
          @for (n of [1, 2, 3]; track n) {
            <div class="flex flex-col gap-2">
              <span uiSkeleton class="block h-4 w-2/3"></span>
              <span uiSkeleton class="block h-3 w-1/3"></span>
            </div>
          }
        </div>
      } @else if (rows().length) {
        <div uiOptionGroup [selectOnArrow]="false" aria-label="Tareas" class="pb-2" data-testid="mention-results">
          @for (a of rows(); track a.id) {
            <ui-option-row
              [title]="a.title"
              [subtitle]="a.key + ' · ' + a.courseName"
              [label]="a.title + ', ' + a.key + ', ' + a.courseName"
              (click)="pick(a)"
            />
          }
        </div>
      } @else {
        <p class="px-4 pb-6 text-ink-muted" role="status" data-testid="mention-empty">Sin tareas que coincidan</p>
      }
      <div uiSheetFooter>
        <button uiButton variant="ghost" size="lg" class="w-full" type="button" (click)="open.set(false)">Cancelar</button>
      </div>
    </ui-sheet>
  `,
})
export class MentionSheet {
  readonly #http = inject(HttpClient);
  readonly #injector = inject(Injector);

  /** Whether the sheet is open; two-way bindable. */
  readonly open = model(false);
  /** What was typed after the `#`: it pre-fills the search each time the sheet opens. */
  readonly initialQuery = input('');
  /** The child, or the channel's course and school: it ranks the list, never widens it (BR .11). */
  readonly context = input<MentionContext>({});
  /** The key of the tapped assignment, bare (the caller adds the space). */
  readonly picked = output<string>();
  /** Fires once the sheet is shut, however it closed. */
  readonly closed = output<void>();

  protected readonly query = linkedSignal(() => (this.open() ? this.initialQuery() : ''));
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');

  protected readonly results = rxResource({
    params: () => (this.open() ? { search: this.query().trim(), context: this.context() } : undefined),
    // A new query unsubscribes from the pending timer or request, so a stale answer never lands.
    stream: ({ params }) => {
      const query: Record<string, string> = { search: params.search };
      const { courseId, studentId, schoolId } = params.context;
      if (courseId) query['courseId'] = courseId;
      if (studentId) query['studentId'] = studentId;
      if (schoolId) query['schoolId'] = schoolId;
      return timer(MENTION_SHEET_DEBOUNCE_MS).pipe(switchMap(() => this.#http.get<MentionableAssignment[]>(URL, { params: query })));
    },
  });

  protected readonly rows = () => this.results.value() ?? [];

  constructor() {
    // The sheet puts focus on "Cerrar" when it opens; the search field is where typing goes on.
    effect(() => {
      if (this.open()) afterNextRender(() => this.search()?.nativeElement.focus({ preventScroll: true }), { injector: this.#injector });
    });
  }

  protected pick(a: MentionableAssignment): void {
    this.picked.emit(a.key);
    this.open.set(false);
  }
}
