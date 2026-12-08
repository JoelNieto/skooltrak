import { Component, computed, input, linkedSignal, model, output } from '@angular/core';
import { Alert } from '../components/alert';
import { Avatar, avatarColor, childColor } from '../components/avatar';
import { Button } from '../components/button';
import { Chip } from '../components/chip';
import { UiInput } from '../components/field';
import { Icon } from '../components/icon';
import { OptionGroup, OptionRow } from '../components/option-row';
import { Sheet, SheetFooter } from '../components/sheet';
import { Skeleton } from '../components/skeleton';

/** FR-MOB-005.13: with more than this many recipients the search field appears. */
export const RECIPIENT_SEARCH_THRESHOLD = 8;

/** A linked child as the **Sobre** pills list them. The order of the array is the order of the pills. */
export interface RecipientChild {
  id: string;
  /** Full name; the pill shows the first name. */
  name: string;
  /** "4.° B"; null or empty reads "Sin grupo". */
  group: string | null;
  school: { id: string; name: string };
  /** The child's place in the family: their avatar colour (DSG-001-S04). */
  colorIndex: number;
}

/** Who the guardian can write to: one of the child's teachers, or the child's school. */
export interface SheetRecipient {
  /** Unique within the list; the app chooses it (a teacher's user id, a school's id…). */
  id: string;
  kind: 'teacher' | 'school';
  /** The teacher's name, or the school's. */
  name: string;
  /** Courses the teacher teaches this child. */
  courses?: string[];
  /** The group the teacher is the *consejero/a* of; listed first. */
  homeroomOf?: string | null;
  /** *Horario de atención*, informational. */
  officeHours?: string | null;
  /** COM-006 FR .1: the teacher's photo; initials show without it, or when it fails to load. */
  imageUrl?: string | null;
  /** COM-006 BR .8: the teacher's `User.color` (an `hsl(…)` string), mapped to an avatar token. */
  color?: string | null;
  /** COM-006 FR .3: the school's logo, for a school recipient; its initials show without it. */
  logoUrl?: string | null;
  /** The school's colour (a hex), for its initials. */
  primaryColor?: string | null;
}

/** What `confirm` emits: who to write to and about which child. */
export interface RecipientChoice {
  childId: string;
  recipient: SheetRecipient;
}

export type RecipientState = 'ready' | 'loading' | 'error';

/** The sheet's two steps: choose the recipient, then write to them (COM-006 FR .13). */
export type RecipientPhase = 'choose' | 'write';

/** "Tomás Docente" matches "tomas", "MATEMÁTICAS" matches "matematicas". */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();
}

/** What the teacher is to the child, on one line: *Consejero/a de …* first, then the courses. */
export function teachesText(r: SheetRecipient): string {
  return [r.homeroomOf ? `Consejero/a de ${r.homeroomOf}` : null, ...(r.courses ?? [])].filter(Boolean).join(' · ');
}

export const EMPTY_TEXT = 'Por ahora no hay docentes ni personal de la escuela a quien escribir sobre este hijo.';

/**
 * FR-MOB-005.10 to .16: the "Nuevo mensaje" sheet. The guardian picks the child (**Sobre**, when
 * there are several), then one recipient, then taps "Escribir a …". Presentational: it is fed the
 * children, the chosen child and that child's recipients; the app loads them and opens the composer.
 *
 *   <ui-recipient-sheet [children]="kids" [(child)]="childId" [recipients]="list" [state]="state"
 *     [(open)]="open" (confirm)="write($event)" (retry)="reload()" />
 *
 * - **Sobre**: one `Chip` per child (avatar and first name), with the chosen child's group and school
 *   under them; only with more than one child. `child` is owned by the app: the pills emit
 *   `childChange` and the app loads that child's recipients.
 * - Recipients are one single choice (radio rows): **Docentes de &lt;grupo&gt;** (initials, name,
 *   *Consejero/a de …* then courses, *horario de atención*) and **Escuela** (*Personal de la escuela ·
 *   &lt;school&gt;*). With more than eight, a search field filters by name or course, ignoring
 *   accents and case.
 * - The chosen recipient is the pattern's own state, starting from `recipient` (a pre-chosen id) each
 *   time the sheet opens. When the list changes (another child) it is kept only if that person is
 *   still in the new list (the same teacher teaches both children), else cleared; while the list
 *   is loading it is left alone.
 * - The footer button reads "Escribir a &lt;nombre&gt;" ("Escribir a la escuela") and is disabled until
 *   a choice, and `offline`, with the reason under it. Confirming emits `confirm` and leaves the sheet
 *   open: the app decides (close and open a conversation, or switch to the `write` phase). Closing any
 *   other way emits nothing.
 * - States: `loading` (skeleton rows), `error` ("Reintentar"), and an empty list.
 *
 * COM-006 FR .13, the `write` phase (the app sets `phase`; it owns it): the child pills and the list fold
 * to one line, *Para · {avatar} {nombre} · Cambiar* (`changeRecipient`: the app sets `phase` back to
 * `choose`; nothing typed is lost because the message fields are the app's). The app's message fields are
 * projected with `uiRecipientMessage`, `error` shows above the button (`role="alert"`), and the footer
 * button is **Enviar** (`send`), disabled by `sendDisabled` or `offline`, busy with `sending`:
 *
 *   <ui-recipient-sheet ... [phase]="phase()" [error]="failed()" [sendDisabled]="!valid()" [sending]="busy()"
 *     (changeRecipient)="phase.set('choose')" (send)="submit()">
 *     <div uiRecipientMessage>...Mensaje...</div>
 *   </ui-recipient-sheet>
 */
@Component({
  selector: 'ui-recipient-sheet',
  imports: [Alert, Avatar, Button, Chip, Icon, OptionGroup, OptionRow, Sheet, SheetFooter, Skeleton, UiInput],
  host: { class: 'ui-recipient-sheet contents' },
  template: `
    <ui-sheet title="Nuevo mensaje" size="expandable" [(open)]="open" (closed)="closed.emit()">
      @if (phase() === 'write') {
        <div class="flex min-h-11 items-center gap-2 px-4 pb-2" data-testid="recipient-para">
          <span class="text-xs font-semibold text-ink-muted">Para</span>
          @if (chosen(); as r) {
            <ui-avatar
              [name]="r.name"
              [src]="(r.kind === 'school' ? r.logoUrl : r.imageUrl) ?? undefined"
              [color]="faceColor(r)"
              [shape]="r.kind === 'school' ? 'square' : 'circle'"
              [size]="32"
            />
            <span
              class="min-w-0 flex-1 text-sm font-semibold wrap-anywhere text-ink-strong"
              data-testid="recipient-para-name"
            >
              {{ r.kind === 'school' ? 'Personal de la escuela · ' + r.name : r.name }}
            </span>
          } @else {
            <span class="flex-1"></span>
          }
          <button
            type="button"
            class="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            data-testid="recipient-change"
            (click)="changeRecipient.emit()"
          >
            Cambiar
          </button>
        </div>
        <ng-content select="[uiRecipientMessage]" />
      } @else {
        @if (children().length > 1) {
          <section class="px-4 pb-3" aria-labelledby="recipient-about">
            <h3 id="recipient-about" class="pb-2 text-xs font-semibold text-ink-muted">Sobre</h3>
            <div role="group" aria-labelledby="recipient-about" class="flex flex-wrap gap-2">
              @for (c of children(); track c.id) {
                <button
                  uiChip
                  class="min-h-11"
                  [pressed]="c.id === child()"
                  [attr.data-testid]="'about-' + c.id"
                  (click)="child.set(c.id)"
                >
                  <ui-avatar class="[--ui-avatar-size:1.5rem]" [name]="c.name" [color]="color(c)" [size]="32" />
                  {{ firstName(c) }}
                </button>
              }
            </div>
            @if (detail(); as text) {
              <p class="mt-2 text-sm wrap-anywhere text-ink-muted" data-testid="recipient-child-detail">{{ text }}</p>
            }
          </section>
        }

        @switch (state()) {
          @case ('loading') {
            <div
              class="flex flex-col gap-3 px-4 pb-6"
              role="status"
              aria-busy="true"
              aria-label="Cargando destinatarios"
            >
              @for (n of [1, 2, 3, 4]; track n) {
                <div class="flex items-center gap-3" data-testid="recipient-skeleton">
                  <span uiSkeleton class="block size-11 rounded-full"></span>
                  <span class="flex flex-1 flex-col gap-2">
                    <span uiSkeleton class="block h-4 w-2/3"></span>
                    <span uiSkeleton class="block h-3 w-1/2"></span>
                  </span>
                </div>
              }
            </div>
          }
          @case ('error') {
            <div class="px-4 pb-6">
              <div uiAlert tone="danger">
                <ui-icon name="circle-alert" />
                <span>No se pudieron cargar los destinatarios.</span>
                <button uiButton variant="ghost" size="sm" type="button" (click)="retry.emit()">Reintentar</button>
              </div>
            </div>
          }
          @default {
            @if (!recipients().length) {
              <p class="px-4 pb-6 text-sm text-ink-muted" data-testid="recipient-empty">{{ emptyText }}</p>
            } @else {
              @if (searchable()) {
                <div class="px-4 pb-2">
                  <input
                    uiInput
                    type="search"
                    class="w-full"
                    placeholder="Buscar docente o materia"
                    aria-label="Buscar docente o materia"
                    autocomplete="off"
                    data-testid="recipient-search"
                    [value]="query()"
                    (input)="query.set($any($event.target).value)"
                  />
                </div>
              }
              @if (!teachers().length && !schools().length) {
                <p class="px-4 pb-6 text-sm wrap-anywhere text-ink-muted" role="status" data-testid="recipient-none">
                  Sin resultados para «{{ query().trim() }}».
                </p>
              } @else {
                <div uiOptionGroup aria-label="Destinatarios" class="pb-4">
                  @if (teachers().length) {
                    <div
                      class="px-4 pt-3 pb-1 text-xs font-semibold text-ink-muted wrap-anywhere"
                      aria-hidden="true"
                      data-testid="recipient-heading"
                    >
                      {{ teachersHeading() }}
                    </div>
                    @for (r of teachers(); track r.id) {
                      <ui-option-row
                        mode="radio"
                        [title]="r.name"
                        [subtitle]="teachesText(r)"
                        [detail]="hours(r)"
                        [label]="rowLabel(r)"
                        [selected]="pick() === r.id"
                        (click)="pick.set(r.id)"
                      >
                        <ui-avatar
                          uiOptionLead
                          [name]="r.name"
                          [src]="r.imageUrl ?? undefined"
                          [color]="faceColor(r)"
                          [size]="44"
                        />
                      </ui-option-row>
                    }
                  }
                  @if (schools().length) {
                    <div
                      class="px-4 pt-3 pb-1 text-xs font-semibold text-ink-muted"
                      aria-hidden="true"
                      data-testid="recipient-heading"
                    >
                      Escuela
                    </div>
                    @for (r of schools(); track r.id) {
                      <ui-option-row
                        mode="radio"
                        [title]="'Personal de la escuela · ' + r.name"
                        subtitle="Pagos, documentos, horarios, transporte…"
                        [label]="'Personal de la escuela, ' + r.name + ', pagos, documentos, horarios, transporte'"
                        [selected]="pick() === r.id"
                        (click)="pick.set(r.id)"
                      >
                        <ui-avatar
                          uiOptionLead
                          shape="square"
                          [name]="r.name"
                          [src]="r.logoUrl ?? undefined"
                          [color]="faceColor(r)"
                          [size]="44"
                        />
                      </ui-option-row>
                    }
                  }
                </div>
              }
            }
          }
        }
      }

      <div uiSheetFooter>
        @if (phase() === 'write' && error(); as message) {
          <div uiAlert tone="danger" role="alert" class="mb-2" data-testid="recipient-error">
            <ui-icon name="circle-alert" />
            <span>{{ message }}</span>
          </div>
        }
        @if (offline()) {
          <p class="pb-2 text-sm text-ink-muted" data-testid="recipient-offline">
            Sin conexión: podrás hacerlo cuando vuelvas a tener señal.
          </p>
        }
        @if (phase() === 'write') {
          <button
            uiButton
            variant="primary"
            size="lg"
            type="button"
            class="h-auto min-h-12 w-full py-2"
            data-testid="recipient-send"
            [loading]="sending()"
            [disabled]="sendDisabled() || sending() || offline()"
            (click)="sendMessage()"
          >
            <ui-icon name="send" /> Enviar
          </button>
        } @else {
          <button
            uiButton
            variant="primary"
            size="lg"
            type="button"
            class="h-auto min-h-12 w-full py-2 whitespace-normal wrap-anywhere"
            data-testid="recipient-confirm"
            [disabled]="!chosen() || offline()"
            (click)="confirmChoice()"
          >
            {{ buttonText() }}
          </button>
        }
      </div>
    </ui-sheet>
  `,
})
export class RecipientSheet {
  /** Every linked child, in the order of the pills and of their avatar colours. */
  readonly children = input.required<RecipientChild[]>();
  /** The chosen child's id. Two-way bindable: the pills emit `childChange`. */
  readonly child = model.required<string>();
  /** Who the guardian can write to about the chosen child: teachers, then the school's inbox when it has a handler. */
  readonly recipients = input<SheetRecipient[]>([]);
  /** A recipient id chosen when the sheet opens (the course's teacher card). */
  readonly recipient = input<string | null>(null);
  /** Of the recipients of the chosen child. */
  readonly state = input<RecipientState>('ready');
  /** FR-MOB-005.16: the button is disabled and says why. */
  readonly offline = input(false);
  /** Whether the sheet is open; two-way bindable. */
  readonly open = model(false);
  /** `choose`: child and recipient; `write`: the folded *Para* line and the app's message fields (COM-006 FR .13). The app owns it. */
  readonly phase = input<RecipientPhase>('choose');
  /** `write`: why the last send failed, above the button. */
  readonly error = input<string | null>(null);
  /** `write`: *Enviar* waits for the message to be valid. */
  readonly sendDisabled = input(false);
  /** `write`: *Enviar* is busy; sending twice is not possible. */
  readonly sending = input(false);
  /** "Escribir a …": the child and the recipient. The sheet stays open; the app decides what follows. */
  readonly confirm = output<RecipientChoice>();
  /** `write`: *Cambiar*; the app sets `phase` back to `choose`. */
  readonly changeRecipient = output<void>();
  /** `write`: *Enviar*. */
  readonly send = output<void>();
  /** "Reintentar" in the error state. */
  readonly retry = output<void>();
  /** The sheet shut, by whatever route. */
  readonly closed = output<void>();

  protected readonly emptyText = EMPTY_TEXT;
  protected readonly teachesText = teachesText;

  protected readonly query = linkedSignal<boolean, string>({ source: this.open, computation: () => '' });

  /** The chosen recipient's id; see the class doc for when it resets and when it survives. */
  protected readonly pick = linkedSignal<
    { list: SheetRecipient[]; state: RecipientState; open: boolean },
    string | null
  >({
    source: () => ({ list: this.recipients(), state: this.state(), open: this.open() }),
    computation: (src, prev) => {
      if (!prev || (src.open && !prev.source.open)) return this.recipient();
      if (src.state !== 'ready') return prev.value;
      return prev.value && src.list.some((r) => r.id === prev.value) ? prev.value : null;
    },
  });

  /** The chosen recipient, once the list has it. */
  protected readonly chosen = computed(() => {
    if (this.state() !== 'ready') return null;
    return this.recipients().find((r) => r.id === this.pick()) ?? null;
  });

  protected readonly current = computed(() => this.children().find((c) => c.id === this.child()) ?? null);
  protected readonly searchable = computed(() => this.recipients().length > RECIPIENT_SEARCH_THRESHOLD);

  readonly #matches = computed(() => {
    const q = foldText(this.query().trim());
    const list = this.recipients();
    if (!this.searchable() || !q) return list;
    return list.filter((r) => foldText([r.name, ...(r.courses ?? []), r.homeroomOf ?? ''].join(' ')).includes(q));
  });
  protected readonly teachers = computed(() => this.#matches().filter((r) => r.kind === 'teacher'));
  protected readonly schools = computed(() => this.#matches().filter((r) => r.kind === 'school'));

  protected readonly teachersHeading = computed(() => {
    const group = this.current()?.group?.trim();
    return group ? `Docentes de ${group}` : 'Docentes';
  });

  /** The chosen child's group and school under the pills. */
  protected readonly detail = computed(() => {
    const c = this.current();
    return c ? `${c.group?.trim() || 'Sin grupo'} · ${c.school.name}` : '';
  });

  protected readonly buttonText = computed(() => {
    const r = this.chosen();
    if (!r) return 'Escribir';
    return r.kind === 'school' ? 'Escribir a la escuela' : `Escribir a ${r.name}`;
  });

  protected color(c: RecipientChild) {
    return childColor(c.colorIndex);
  }

  /** BR .8: initials sit on the person's, or the school's, colour token. */
  protected faceColor(r: SheetRecipient) {
    return avatarColor(r.kind === 'school' ? r.primaryColor : r.color, r.id);
  }

  protected firstName(c: RecipientChild): string {
    return c.name.trim().split(/\s+/)[0] || c.name;
  }

  protected hours(r: SheetRecipient): string | undefined {
    return r.officeHours ? `Horario de atención: ${r.officeHours}` : undefined;
  }

  /** "Tomás Docente, Matemáticas 7.°, horario de atención martes 2:00 p. m." */
  protected rowLabel(r: SheetRecipient): string {
    return [r.name, teachesText(r), r.officeHours ? `horario de atención ${r.officeHours}` : '']
      .filter(Boolean)
      .join(', ');
  }

  protected confirmChoice(): void {
    const recipient = this.chosen();
    if (!recipient || this.offline()) return;
    this.confirm.emit({ childId: this.child(), recipient });
  }

  protected sendMessage(): void {
    if (this.sendDisabled() || this.sending() || this.offline()) return;
    this.send.emit();
  }
}
