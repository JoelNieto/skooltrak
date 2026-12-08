import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Icon,
  MessageBubble,
  PageHeader,
  Spinner,
  Composer,
  ThreadScrollPane,
  Toast,
  UiInput,
  UiSelect,
} from '#/ui';
import {
  InboxConversationDetail,
  InboxConversationSummary,
  InboxCategoryOption,
  InboxEvent,
  InboxFilterKey,
  InboxHandler,
  InboxMessage,
} from '@/shared';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorMessage } from './channel-form';
import { injectAssignmentMentions } from './assignment-mention-source';
import { CommunicationApi } from './communication-api';

const API = '/api/v1/communication/inbox';
const REFRESH_MS = 15_000;

/** COM-004 FR .9: the list filters. The first three show open conversations; *Resueltas* the rest. */
const FILTERS: { key: InboxFilterKey; label: string }[] = [
  { key: 'ALL', label: 'Todas' },
  { key: 'UNASSIGNED', label: 'Sin asignar' },
  { key: 'MINE', label: 'Asignadas a mí' },
  { key: 'RESOLVED', label: 'Resueltas' },
];

/** A message or an assignment change, in the order they happened. */
type TimelineItem =
  | { kind: 'message'; at: string; message: InboxMessage }
  | { kind: 'event'; at: string; event: InboxEvent };

/** COM-004 FR .10, .12: how staff read an assignment or status change in the conversation. */
export function eventText(e: InboxEvent, parentId?: string): string {
  const actor = e.actor?.name;
  const assignee = e.assignee?.name ?? 'alguien';
  if (e.type === 'RESOLVED') return `${actor ?? 'Alguien'} marcó la conversación como resuelta`;
  if (e.type === 'REOPENED') {
    return e.actor && e.actor.id === parentId
      ? `${e.actor.name} escribió de nuevo y la conversación se reabrió`
      : `${actor ?? 'Alguien'} reabrió la conversación`;
  }
  if (e.type === 'UNASSIGNED') return `${assignee} dejó de atender la bandeja; la conversación quedó sin asignar`;
  if (e.type === 'CATEGORY_CHANGED') return `${actor ?? 'Alguien'} cambió la categoría a ${e.category?.name ?? '—'}`;
  if (!actor) return `Asignada automáticamente por categoría a ${assignee}`;
  if (e.actor?.id === e.assignee?.id) return `${actor} tomó la conversación`;
  return `${actor} asignó la conversación a ${assignee}`;
}

/**
 * COM-004 *Bandeja de la escuela* (FR .9–.11): the questions parents send to "Personal de la
 * escuela" in the schools the caller handles. A handler takes one or an admin assigns it; any handler
 * answers, and parents never see who did (BR .14). The assignee or an admin resolves it; any handler,
 * or the parent writing again, reopens it (FR .12, BR .9).
 */
@Component({
  selector: 'app-inbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Alert,
    PageHeader,
    RouterLink,
    Badge,
    Button,
    Icon,
    Spinner,
    EmptyState,
    MessageBubble,
    Composer,
    ThreadScrollPane,
    UiInput,
    UiSelect,
    FormsModule,
    DatePipe,
  ],
  template: `
    <lib-page-header
      [breadcrumbs]="[{ label: 'Inicio', link: '/' }, { label: 'Bandeja de la escuela' }]"
      title="Bandeja de la escuela"
      subtitle="Preguntas generales de los acudientes. Ellos ven tus respuestas como «Personal de la escuela»."
    />

    <div class="flex flex-col md:flex-row gap-4 md:h-[calc(100vh-12rem)]">
      <aside
        class="md:w-96 shrink-0 border border-line rounded-lg flex flex-col bg-surface-1 min-h-0"
        aria-label="Conversaciones de la bandeja"
      >
        <div class="p-2 grid gap-2 border-b border-line">
          <div class="flex flex-wrap gap-1" role="group" aria-label="Filtro">
            @for (f of filters; track f.key) {
              <button
                uiButton
                size="sm"
                type="button"
                [variant]="filter() === f.key ? 'primary' : 'ghost'"
                [attr.aria-pressed]="filter() === f.key"
                (click)="filter.set(f.key)"
              >
                {{ f.label }}
              </button>
            }
          </div>
          <input
            uiInput
            type="search"
            aria-label="Buscar por acudiente, estudiante o asunto"
            placeholder="Buscar por acudiente, estudiante o asunto…"
            [ngModel]="query()"
            (ngModelChange)="query.set($event)"
          />
          @if ((schools.value() ?? []).length > 1) {
            <select uiSelect aria-label="Escuela" [ngModel]="schoolId()" (ngModelChange)="schoolId.set($event)">
              <option value="">Todas las escuelas</option>
              @for (s of schools.value() ?? []; track s.id) {
                <option [value]="s.id">{{ s.name }}</option>
              }
            </select>
          }
          <!-- COM-004 FR .9: categories belong to a school, so the filter needs one. -->
          @if (filterSchoolId()) {
            <select uiSelect aria-label="Categoría" [ngModel]="categoryId()" (ngModelChange)="categoryId.set($event)">
              <option value="">Todas las categorías</option>
              @for (k of filterCategories.value() ?? []; track k.id) {
                <option [value]="k.id">{{ k.name }}{{ k.active ? '' : ' (inactiva)' }}</option>
              }
            </select>
          }
        </div>
        @if (list.isLoading() && !list.hasValue()) {
          <div class="flex justify-center py-8"><span uiSpinner></span></div>
        } @else {
          <ul class="flex-1 overflow-y-auto p-2 grid content-start gap-1">
            @for (c of list.value() ?? []; track c.id) {
              <li>
                <a
                  [routerLink]="['/communication/inbox', c.id]"
                  class="flex items-start gap-2 rounded-lg px-3 py-2 transition-colors hover:bg-surface-2"
                  [class.bg-action-subtle]="c.id === id()"
                  [attr.aria-current]="c.id === id() ? 'page' : null"
                >
                  <span class="min-w-0 flex-1">
                    <span class="block font-medium text-ink-strong truncate">{{ c.subject }}</span>
                    @if (c.category) {
                      <span class="block text-xs text-ink-muted truncate">{{ c.category.name }}</span>
                    }
                    <span class="block text-xs text-ink-muted truncate">
                      {{ c.parent.name }}
                      @if (c.student) {
                        · {{ c.student.name }}
                      }
                    </span>
                    <span class="block text-xs text-ink-muted truncate">{{ c.lastMessagePreview }}</span>
                    <span class="flex items-center gap-1 text-xs text-ink-muted mt-1">
                      @if (c.status === 'RESOLVED') {
                        <span uiBadge tone="success" size="sm">Resuelta</span>
                      }
                      @if (c.assignee) {
                        <ui-icon name="user" /> {{ c.assignee.name }}
                      } @else {
                        <span uiBadge tone="warning" size="sm">Sin asignar</span>
                      }
                    </span>
                  </span>
                  <span class="flex flex-col items-end gap-1 shrink-0">
                    <span class="text-[11px] text-ink-muted">{{ c.lastMessageAt | date: 'short' }}</span>
                    @if (c.unread > 0) {
                      <span uiBadge tone="new" size="sm" [attr.aria-label]="c.unread + ' sin leer'">{{
                        c.unread
                      }}</span>
                    }
                    @if (c.awaitingAnswer) {
                      <span uiBadge tone="warning" size="sm">Por responder</span>
                    }
                  </span>
                </a>
              </li>
            } @empty {
              <li class="text-center text-sm text-ink-muted py-6">No hay mensajes en la bandeja.</li>
            }
          </ul>
        }
      </aside>

      <section class="flex-1 border border-line rounded-lg flex flex-col bg-surface-1 min-w-0 min-h-96">
        @if (id()) {
          @if (conversation.isLoading() && !conversation.hasValue()) {
            <div class="flex justify-center py-12"><span uiSpinner></span></div>
          } @else if (conversation.error()) {
            <div class="p-4">
              <lib-empty-state title="Conversación no disponible" icon="circle-alert" color="warning" />
            </div>
          } @else if (conversation.value(); as c) {
            <header class="p-3 border-b border-line grid gap-2">
              <div>
                <h2 class="font-semibold text-ink-strong">{{ c.subject }}</h2>
                <p class="text-sm text-ink-muted">
                  {{ c.parent.name }}
                  @if (c.student) {
                    · Sobre {{ c.student.name }}
                  }
                  · {{ c.school.name }}
                </p>
              </div>
              <!-- COM-004 FR .12: the category, and moving it while open. -->
              <div class="flex flex-wrap items-center gap-2" data-testid="inbox-category">
                <span class="text-sm text-ink-muted flex items-center gap-1">
                  <ui-icon name="tag" /> {{ c.category?.name ?? 'Sin categoría' }}
                </span>
                @if (c.canChangeCategory && moveOptions().length) {
                  <select
                    uiSelect
                    aria-label="Cambiar categoría"
                    [ngModel]="''"
                    (ngModelChange)="changeCategory($event)"
                    [disabled]="assigning()"
                  >
                    <option value="" disabled>Cambiar categoría…</option>
                    @for (k of moveOptions(); track k.id) {
                      <option [value]="k.id">{{ k.name }}</option>
                    }
                  </select>
                }
              </div>
              <!-- COM-004 FR .10: who follows it up. -->
              <div class="flex flex-wrap items-center gap-2" data-testid="inbox-assignment">
                @if (c.assignee) {
                  <span class="text-sm text-ink-strong">Asignada a {{ c.assignee.name }}</span>
                } @else {
                  <span uiBadge tone="warning" size="sm">Sin asignar</span>
                }
                @if (c.canTake) {
                  <button uiButton variant="primary" size="sm" type="button" [disabled]="assigning()" (click)="take()">
                    <ui-icon name="user-plus" /> Tomar
                  </button>
                }
                @if (c.canReassign && reassignOptions().length) {
                  <form class="flex items-center gap-1" (submit)="reassign($event)" aria-label="Reasignar">
                    <select
                      uiSelect
                      name="assignee"
                      aria-label="Reasignar a"
                      [ngModel]="reassignTo()"
                      (ngModelChange)="reassignTo.set($event)"
                    >
                      <option value="" disabled>Reasignar a…</option>
                      @for (h of reassignOptions(); track h.userId) {
                        <option [value]="h.userId">{{ h.name }}</option>
                      }
                    </select>
                    <button
                      uiButton
                      variant="secondary"
                      size="sm"
                      type="submit"
                      [disabled]="!reassignTo() || assigning()"
                    >
                      Reasignar
                    </button>
                  </form>
                }
                <!-- COM-004 FR .12 -->
                @if (c.canResolve) {
                  <button
                    uiButton
                    variant="secondary"
                    size="sm"
                    type="button"
                    [disabled]="assigning()"
                    (click)="resolve()"
                  >
                    <ui-icon name="circle-check" /> Marcar como resuelta
                  </button>
                }
              </div>
              @if (c.status === 'RESOLVED') {
                <div
                  uiAlert
                  tone="success"
                  class="flex flex-wrap items-center justify-between gap-2"
                  data-testid="inbox-resolved"
                >
                  <span>
                    Resuelta{{ c.resolvedBy ? ' por ' + c.resolvedBy.name : '' }}
                    @if (c.resolvedAt) {
                      · {{ c.resolvedAt | date: 'short' }}
                    }
                  </span>
                  @if (c.canReopen) {
                    <button
                      uiButton
                      variant="ghost"
                      size="sm"
                      type="button"
                      [disabled]="assigning()"
                      (click)="reopen()"
                    >
                      <ui-icon name="undo-2" /> Reabrir
                    </button>
                  }
                </div>
              }
            </header>
            <lib-thread-scroll-pane [itemCount]="timeline().length" [lastIsMine]="lastIsStaff()" [resetKey]="c.id">
              @for (item of timeline(); track $index) {
                @if (item.kind === 'message') {
                  <lib-message-bubble
                    [body]="item.message.body"
                    [mentions]="item.message.mentions"
                    [senderName]="item.message.sender?.name ?? ''"
                    [sentAt]="(item.message.createdAt | date: 'short') ?? ''"
                    [mine]="!item.message.fromParent"
                  />
                } @else {
                  <p class="text-center text-xs text-ink-muted py-1" data-testid="inbox-event">
                    {{ eventText(item.event, c.parent.id) }} · {{ item.event.createdAt | date: 'short' }}
                  </p>
                }
              }
            </lib-thread-scroll-pane>
            <p class="px-3 pt-2 text-xs text-ink-muted flex items-center gap-1">
              <ui-icon name="eye-off" /> El acudiente verá tu respuesta como «Personal de la escuela».
            </p>
            <lib-composer
              size="reply"
              class="block border-t border-line bg-surface-1 p-2"
              label="Escribe un mensaje…"
              placeholder="Escribe un mensaje…"
              [maxLength]="5000"
              [mentions]="mentions()"
              [busy]="sending()"
              [error]="sendError()"
              [(value)]="replyDraft"
              (submitted)="send($event.body)"
            />
          }
        } @else {
          <div class="p-4">
            <lib-empty-state
              title="Elige una conversación"
              description="Aquí llegan las preguntas generales de los acudientes."
              icon="inbox"
            />
          </div>
        }
      </section>
    </div>
  `,
})
export default class Inbox {
  #api = inject(CommunicationApi);
  #toast = inject(Toast);

  /** Route param on /communication/inbox/:id. */
  readonly id = input<string>();

  readonly filters = FILTERS;
  readonly eventText = eventText;
  readonly filter = signal<InboxFilterKey>('ALL');
  readonly query = signal('');
  readonly schoolId = signal('');
  readonly categoryId = signal('');
  readonly sending = signal(false);
  /** The reply box: cleared only after the server saved; a failure keeps the draft and shows here. */
  readonly replyDraft = signal('');
  readonly sendError = signal<string | null>(null);
  readonly assigning = signal(false);
  readonly reassignTo = signal('');

  readonly schools = httpResource<{ id: string; name: string }[]>(() => `${API}/schools`, { defaultValue: [] });
  readonly list = httpResource<InboxConversationSummary[]>(
    () => ({
      url: API,
      params: {
        q: this.query().trim(),
        schoolId: this.schoolId(),
        filter: this.filter(),
        categoryId: this.filterSchoolId() ? this.categoryId() : '',
      },
    }),
    { defaultValue: [] },
  );
  readonly conversation = httpResource<InboxConversationDetail>(() => {
    const id = this.id();
    return id ? `${API}/${id}` : undefined;
  });
  /** FR .10: the school's handlers, to reassign to. */
  /** COM-004 FR .9: the chosen school, or the only one the caller handles. */
  readonly filterSchoolId = computed(() => {
    const schools = this.schools.value() ?? [];
    return this.schoolId() || (schools.length === 1 ? schools[0].id : '');
  });
  readonly filterCategories = httpResource<InboxCategoryOption[]>(
    () => {
      const schoolId = this.filterSchoolId();
      return schoolId ? { url: `${API}/categories`, params: { schoolId } } : undefined;
    },
    { defaultValue: [] },
  );
  /** FR .12: the conversation's school's other active categories. */
  readonly conversationCategories = httpResource<InboxCategoryOption[]>(
    () => {
      const c = this.conversation.value();
      return c?.canChangeCategory ? { url: `${API}/categories`, params: { schoolId: c.school.id } } : undefined;
    },
    { defaultValue: [] },
  );
  readonly moveOptions = computed(() => {
    const current = this.conversation.value()?.category?.id;
    return (this.conversationCategories.value() ?? []).filter((k) => k.active && k.id !== current);
  });

  readonly assignees = httpResource<InboxHandler[]>(
    () => {
      const c = this.conversation.value();
      return c?.canReassign ? { url: `${API}/handlers`, params: { schoolId: c.school.id } } : undefined;
    },
    { defaultValue: [] },
  );
  readonly reassignOptions = computed(() => {
    const current = this.conversation.value()?.assignee?.id;
    return (this.assignees.value() ?? []).filter((h) => h.userId !== current);
  });

  readonly timeline = computed<TimelineItem[]>(() => {
    const c = this.conversation.value();
    if (!c) return [];
    const items: TimelineItem[] = [
      ...c.messages.map((message) => ({ kind: 'message' as const, at: message.createdAt, message })),
      ...c.history.map((event) => ({ kind: 'event' as const, at: event.createdAt, event })),
    ];
    return items.sort((a, b) => a.at.localeCompare(b.at));
  });

  /** ACA-003 FR .8, BR .11: `#` suggestions, ranked by the conversation's school and child. */
  protected readonly mentions = injectAssignmentMentions(() => {
    const c = this.conversation.value();
    return { schoolId: c?.school.id, studentId: c?.student?.id };
  });

  readonly lastIsStaff = computed(() => {
    const messages = this.conversation.value()?.messages ?? [];
    return !!messages.length && !messages[messages.length - 1].fromParent;
  });

  constructor() {
    effect(() => {
      // Opening one marks it read for me and may change the sidebar badge (FR .13).
      if (this.conversation.hasValue()) {
        this.list.reload();
        this.#api.refreshUnread();
      }
    });
    effect(() => {
      if (this.id()) this.reassignTo.set('');
    });
    const timer = setInterval(() => {
      this.list.reload();
      if (this.id()) this.conversation.reload();
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** FR .10: the caller takes the conversation. */
  take() {
    return this.#assign(undefined, 'Conversación tomada');
  }

  /** FR .10: the assignee or an admin hands it to another handler. */
  reassign(event: Event) {
    event.preventDefault();
    const to = this.reassignTo();
    if (!to) return;
    return this.#assign(to, 'Conversación reasignada');
  }

  /** FR .12: the assignee or an admin marks it resolved. */
  /** FR .12: any handler moves the open conversation to another category. */
  changeCategory(categoryId: string) {
    if (!categoryId) return;
    return this.#change((id) => this.#api.changeInboxCategory(id, categoryId), 'Categoría cambiada');
  }

  resolve() {
    return this.#change((id) => this.#api.resolveInbox(id), 'Conversación resuelta');
  }

  /** FR .12: any handler reopens it. */
  reopen() {
    return this.#change((id) => this.#api.reopenInbox(id), 'Conversación reabierta');
  }

  #assign(assigneeUserId: string | undefined, success: string) {
    return this.#change((id) => this.#api.assignInbox(id, assigneeUserId), success);
  }

  async #change(action: (id: string) => Promise<unknown>, success: string) {
    const id = this.id();
    if (!id) return;
    this.assigning.set(true);
    try {
      await action(id);
      this.#toast.showSuccess(success);
      this.reassignTo.set('');
    } catch (e) {
      // 409: someone else took it first; the reload below shows who.
      this.#toast.showError(errorMessage(e));
    } finally {
      this.assigning.set(false);
      this.conversation.reload();
      this.list.reload();
    }
  }

  async send(body: string) {
    const id = this.id();
    if (!id) return;
    this.sending.set(true);
    this.sendError.set(null);
    try {
      await this.#api.sendInbox(id, body);
      this.replyDraft.set('');
      this.conversation.reload();
      this.list.reload();
    } catch (e) {
      this.sendError.set(errorMessage(e));
    } finally {
      this.sending.set(false);
    }
  }
}
