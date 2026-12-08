import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { ChannelSummary, DirectConversationSummary, shortWhen } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { Component, effect, computed, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ListSkeleton } from '../core/list-skeleton';
import { MySchools } from '../core/my-schools';
import { Unread } from '../core/unread';
import { byLatest, channelRow, directRow, MessageRow, rowCaption } from './message-rows';
import { NewMessageSheet } from './new-message-sheet';
import { RowAvatar } from './row-avatar';
import { refreshable } from '../core/screen-refresh';

type KindFilter = 'all' | 'channel' | 'direct';

/**
 * FR-MOB-003.4: every channel and direct conversation the guardian belongs to, from all schools, in
 * one list by latest activity. Each row shows who it is with (the school's crest on the avatar), its
 * title and time, what or whom it is about and its school, a preview and its unread count;
 * filters narrow by school and by channels or direct. `GET channels` and `GET direct` already
 * return the guardian's items across organizations (BR-MOB-003.2). *Escribir* starts a conversation
 * with a teacher or the school (FR .14).
 */
@Component({
  selector: 'mob-messages',
  imports: [Alert, Button, EmptyState, Icon, ListSkeleton, NewMessageSheet, RouterLink, RowAvatar],
  template: `
    <div class="page" data-testid="messages">
      <header class="bar">
        <h1 class="title">Mensajes</h1>
        <!-- FR-MOB-003.14: write to a teacher or the school (COM-004). -->
        <button type="button" class="write tap" data-testid="write" (click)="writing.set(true)">
          <ui-icon name="square-pen" /> Escribir
        </button>
      </header>
      <!-- FR-MOB-005.10, COM-006 FR .13: the child and the recipient are chosen, and the first message written, in a sheet. -->
      <mob-new-message-sheet
        [(open)]="writing"
        [forChild]="preset()?.forChild"
        [toTeacher]="preset()?.toTeacher"
        [about]="preset()?.about"
      />

      <div role="group" aria-label="Tipo" class="seg">
        @for (k of kinds; track k.value) {
          <button type="button" class="seg-btn tap" [attr.aria-pressed]="kind() === k.value" (click)="kind.set(k.value)">
            {{ k.label }}
          </button>
        }
      </div>
      @if (schoolOptions().length > 1) {
        <div role="group" aria-label="Colegio" class="chips">
          <button type="button" class="chip tap" [attr.aria-pressed]="school() === null" (click)="school.set(null)">
            Todos los colegios
          </button>
          @for (s of schoolOptions(); track s.key) {
            <button type="button" class="chip tap" [attr.aria-pressed]="school() === s.key" (click)="school.set(s.key)">
              {{ s.name }}
            </button>
          }
        </div>
      }

      @if (lists.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudieron cargar tus mensajes.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="lists.reload()">Reintentar</button>
        </div>
      } @else if (lists.value()) {
        @if (visible().length) {
          <ul class="inset-list rows" role="list" aria-label="Conversaciones">
            @for (row of visible(); track row.kind + row.id) {
              <li>
                <a class="row" [class.unread]="row.unread > 0" [routerLink]="row.link" [queryParams]="row.query" [attr.data-kind]="row.kind">
                  <mob-row-avatar
                    [avatar]="row.avatar"
                    [imageUrl]="row.imageUrl"
                    [student]="row.student"
                    [school]="row.school"
                  />
                  <span class="main">
                    <span class="line">
                      <span class="row-title">{{ row.title }}</span>
                      @if (row.at) {
                        <span class="when">{{ when(row.at) }}</span>
                      }
                    </span>
                    <span class="context">
                      <span class="sr-only">{{ row.kind === 'channel' ? 'Canal' : 'Directo' }}.</span>
                      {{ caption(row) }}
                    </span>
                    <span class="line">
                      <span class="preview">{{ row.preview ?? 'Sin mensajes todavía' }}</span>
                      @if (row.unread > 0) {
                        <span class="count" [attr.aria-label]="row.unread + ' sin leer'">{{ row.unread }}</span>
                      }
                    </span>
                  </span>
                </a>
              </li>
            }
          </ul>
        } @else {
          <div class="mx">
            <lib-empty-state
              title="Sin mensajes"
              [description]="
                filtered()
                  ? 'No hay conversaciones con estos filtros.'
                  : 'Los canales y conversaciones de tus colegios aparecerán aquí.'
              "
              icon="messages-square"
            />
          </div>
        }
      } @else {
        <mob-list-skeleton class="mx" label="Cargando mensajes" />
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      padding-top: 0.75rem;
    }
    .bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      margin: 0 1rem;
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
      line-height: 2rem;
    }
    /* *Escribir* sits by the title: a floating button would cover the last row's count. */
    .write {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      min-height: 2.5rem;
      padding: 0 1rem;
      border-radius: 9999px;
      background: var(--ui-action);
      color: var(--ui-action-content);
      font-size: 0.875rem;
      font-weight: 600;
      text-decoration: none;
      border: 0;
      font-family: inherit;
    }
    .mx {
      margin: 0 1rem;
    }
    .seg {
      display: flex;
      gap: 0.25rem;
      margin: 0 1rem;
      padding: 0.1875rem;
      border-radius: 9999px;
      background: var(--ui-surface-2);
    }
    .seg-btn {
      flex: 1;
      min-height: 2.25rem;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: var(--ui-ink-muted);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
    }
    .seg-btn[aria-pressed='true'] {
      background: var(--ui-surface-1);
      color: var(--ui-ink-strong);
      box-shadow: 0 0 0 1px var(--ui-line);
    }
    .chips {
      display: flex;
      gap: 0.5rem;
      overflow-x: auto;
      padding: 0 1rem;
      scrollbar-width: none;
    }
    .chip {
      flex: none;
      min-height: 2.25rem;
      padding: 0 0.875rem;
      border-radius: 9999px;
      border: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      color: inherit;
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .chip[aria-pressed='true'] {
      border-color: var(--ui-ink-strong);
      background: var(--ui-ink-strong);
      color: var(--ui-surface-1);
    }
    .rows {
      margin: 0.25rem 1rem 0;
      /* The avatar (3rem, COM-006 §7) after the row's padding and gap. */
      --inset-divider-start: 4.75rem;
    }
    mob-row-avatar {
      --avatar-size: 3rem;
    }
    .row {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.6875rem 1rem;
      color: inherit;
      text-decoration: none;
    }
    .row:focus-visible {
      outline: 2px solid var(--ui-action);
      outline-offset: -2px;
    }
    .main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .line {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .row-title {
      flex: 1;
      min-width: 0;
      font-size: 0.9375rem;
      line-height: 1.25rem;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .when {
      flex: none;
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .context {
      font-size: 0.75rem;
      line-height: 1.125rem;
      color: var(--ui-ink-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .preview {
      flex: 1;
      min-width: 0;
      font-size: 0.8125rem;
      line-height: 1.25rem;
      color: var(--ui-ink-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .unread .row-title {
      font-weight: 700;
    }
    .unread .when {
      color: var(--ui-action);
      font-weight: 600;
    }
    .unread .preview {
      color: var(--ui-ink-strong);
    }
    .count {
      flex: none;
      min-width: 1.25rem;
      height: 1.25rem;
      padding: 0 0.375rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-action);
      color: var(--ui-action-content);
      font-size: 0.6875rem;
      font-weight: 700;
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
  `,
})
export class Messages {
  readonly #http = inject(HttpClient);
  readonly #schools = inject(MySchools);
  readonly #router = inject(Router);

  /** FR-MOB-005.10: *Escribir* is open. */
  protected readonly writing = signal(false);
  /**
   * `?escribir=1` (what the retired /messages/new address redirects to, COM-006 BR .7): open the sheet,
   * once, with `forChild`, `toTeacher` and `about` when they came along (MOB-003-S08's *Escribir* on an assignment).
   */
  readonly escribir = input<string | undefined>();
  readonly forChild = input<string | undefined>();
  readonly toTeacher = input<string | undefined>();
  readonly about = input<string | undefined>();
  /** What the address asked the sheet to start with; kept until it closes, though the address is cleaned at once. */
  protected readonly preset = signal<{ forChild?: string; toTeacher?: string; about?: string } | null>(null);

  protected readonly kinds: { value: KindFilter; label: string }[] = [
    { value: 'all', label: 'Todos' },
    { value: 'channel', label: 'Canales' },
    { value: 'direct', label: 'Directos' },
  ];
  protected readonly kind = signal<KindFilter>('all');
  /** A school id, or an organization's name for rows that have no school. */
  protected readonly school = signal<string | null>(null);

  protected readonly lists = rxResource({
    stream: () =>
      forkJoin({
        channels: this.#http.get<ChannelSummary[]>('/api/v1/communication/channels'),
        direct: this.#http.get<DirectConversationSummary[]>('/api/v1/communication/direct'),
      }),
  });

  protected readonly rows = computed<MessageRow[]>(() => {
    const lists = this.lists.value();
    if (!lists) return [];
    const schools = this.#schools.schools();
    return [
      ...lists.channels.map((c) => channelRow(c, schools)),
      ...lists.direct.map((d) => directRow(d, schools)),
    ].sort(byLatest);
  });

  protected readonly schoolOptions = computed(() => {
    const seen = new Map<string, string>();
    for (const r of this.rows()) seen.set(schoolKey(r), r.school.name);
    return [...seen].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly visible = computed(() =>
    this.rows().filter(
      (r) => (this.kind() === 'all' || r.kind === this.kind()) && (this.school() === null || schoolKey(r) === this.school()),
    ),
  );

  protected readonly filtered = computed(() => this.kind() !== 'all' || this.school() !== null);
  readonly #now = computed(() => (this.lists.value(), new Date()));

  protected when(iso: string): string {
    return shortWhen(iso, this.#now());
  }

  /** BR-MOB-003.6, FR-MOB-003.18: what or whom it is about, then its school when there are several. */
  protected caption(row: MessageRow): string {
    return rowCaption(row, this.#schools.schools().length);
  }

  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.lists);
    void inject(Unread).refresh();
    // The retired /messages/new address (`?escribir=1&forChild=&toTeacher=&about=`) opens the sheet, once.
    effect(() => {
      if (!this.escribir()) return;
      const forChild = this.forChild();
      const toTeacher = this.toTeacher();
      const about = this.about();
      untracked(() => {
        this.preset.set(forChild || toTeacher || about ? { forChild, toTeacher, about } : null);
        this.writing.set(true);
      });
      void this.#router.navigate([], {
        queryParams: { escribir: null, forChild: null, toTeacher: null, about: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });
    // The next opening (Escribir) starts clean.
    effect(() => {
      if (!this.writing()) untracked(() => this.preset.set(null));
    });
  }
}

function schoolKey(r: MessageRow): string {
  return r.school.id ?? `org:${r.school.name}`;
}
