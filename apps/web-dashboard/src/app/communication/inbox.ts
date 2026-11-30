import {
  Badge,
  EmptyState,
  Icon,
  MessageBubble,
  PageHeader,
  Spinner,
  ThreadComposer,
  ThreadScrollPane,
  Toast,
  UiInput,
  UiSelect,
} from '#/ui';
import { InboxConversationDetail, InboxConversationSummary } from '@/shared';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorMessage } from './channel-form';
import { CommunicationApi } from './communication-api';

const API = '/api/v1/communication/inbox';
const REFRESH_MS = 15_000;

/**
 * COM-004 *Bandeja de la escuela* (FR .9, .11): the questions parents send to "Personal de la
 * escuela" in the schools the caller handles. Any handler answers; parents never see who did
 * (BR .14). Assignment and status come in later slices (S03, S04).
 */
@Component({
  selector: 'app-inbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeader,
    RouterLink,
    Badge,
    Icon,
    Spinner,
    EmptyState,
    MessageBubble,
    ThreadComposer,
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
                    <span class="block text-xs text-ink-muted truncate">
                      {{ c.parent.name }}
                      @if (c.student) {
                        · {{ c.student.name }}
                      }
                    </span>
                    <span class="block text-xs text-ink-muted truncate">{{ c.lastMessagePreview }}</span>
                  </span>
                  <span class="flex flex-col items-end gap-1 shrink-0">
                    <span class="text-[11px] text-ink-muted">{{ c.lastMessageAt | date: 'short' }}</span>
                    @if (c.awaitingAnswer) {
                      <span uiBadge tone="new" size="sm">Por responder</span>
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
            <header class="p-3 border-b border-line">
              <h2 class="font-semibold text-ink-strong">{{ c.subject }}</h2>
              <p class="text-sm text-ink-muted">
                {{ c.parent.name }}
                @if (c.student) {
                  · Sobre {{ c.student.name }}
                }
                · {{ c.school.name }}
              </p>
            </header>
            <lib-thread-scroll-pane [itemCount]="c.messages.length" [lastIsMine]="lastIsStaff()" [resetKey]="c.id">
              @for (m of c.messages; track m.id) {
                <lib-message-bubble
                  [body]="m.body"
                  [senderName]="m.sender?.name ?? ''"
                  [sentAt]="(m.createdAt | date: 'short') ?? ''"
                  [mine]="!m.fromParent"
                />
              }
            </lib-thread-scroll-pane>
            <p class="px-3 pt-2 text-xs text-ink-muted flex items-center gap-1">
              <ui-icon name="eye-off" /> El acudiente verá tu respuesta como «Personal de la escuela».
            </p>
            <lib-thread-composer [disabled]="sending()" (send)="send($event)" />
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

  readonly query = signal('');
  readonly schoolId = signal('');
  readonly sending = signal(false);

  readonly schools = httpResource<{ id: string; name: string }[]>(() => `${API}/schools`, { defaultValue: [] });
  readonly list = httpResource<InboxConversationSummary[]>(
    () => ({ url: API, params: { q: this.query().trim(), schoolId: this.schoolId() } }),
    { defaultValue: [] },
  );
  readonly conversation = httpResource<InboxConversationDetail>(() => {
    const id = this.id();
    return id ? `${API}/${id}` : undefined;
  });

  readonly lastIsStaff = computed(() => {
    const messages = this.conversation.value()?.messages ?? [];
    return !!messages.length && !messages[messages.length - 1].fromParent;
  });

  constructor() {
    effect(() => {
      if (this.conversation.hasValue()) this.list.reload();
    });
    const timer = setInterval(() => {
      this.list.reload();
      if (this.id()) this.conversation.reload();
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async send(body: string) {
    const id = this.id();
    if (!id) return;
    this.sending.set(true);
    try {
      await this.#api.sendInbox(id, body);
      this.conversation.reload();
      this.list.reload();
    } catch (e) {
      this.#toast.showError(errorMessage(e));
    } finally {
      this.sending.set(false);
    }
  }
}
