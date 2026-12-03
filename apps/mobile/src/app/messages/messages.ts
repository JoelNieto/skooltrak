import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { ChannelSummary, DirectConversationSummary } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { MySchools } from '../core/my-schools';
import { Unread } from '../core/unread';
import { SchoolCrest } from '../schools/school-crest';
import { byLatest, channelRow, directRow, MessageRow } from './message-rows';

type KindFilter = 'all' | 'channel' | 'direct';

/**
 * FR-MOB-003.4: every channel and direct conversation the guardian belongs to, from all schools, in
 * one list by latest activity. Each row shows its school, title, a preview and its unread count;
 * filters narrow by school and by channels or direct. `GET channels` and `GET direct` already
 * return the guardian's items across organizations (BR-MOB-003.2). *Escribir* starts a conversation
 * with a teacher or the school (FR .14).
 */
@Component({
  selector: 'mob-messages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Button, EmptyState, Icon, RouterLink, SchoolCrest, Skeleton],
  template: `
    <div class="page" data-testid="messages">
      <h1 class="title">Mensajes</h1>

      <div class="filters">
        <div role="group" aria-label="Tipo" class="seg">
          @for (k of kinds; track k.value) {
            <button type="button" class="seg-btn" [attr.aria-pressed]="kind() === k.value" (click)="kind.set(k.value)">
              {{ k.label }}
            </button>
          }
        </div>
        @if (schoolOptions().length > 1) {
          <div role="group" aria-label="Colegio" class="chips">
            <button type="button" class="chip" [attr.aria-pressed]="school() === null" (click)="school.set(null)">
              Todos los colegios
            </button>
            @for (s of schoolOptions(); track s.key) {
              <button type="button" class="chip" [attr.aria-pressed]="school() === s.key" (click)="school.set(s.key)">
                {{ s.name }}
              </button>
            }
          </div>
        }
      </div>

      @if (lists.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudieron cargar tus mensajes.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="lists.reload()">Reintentar</button>
        </div>
      } @else if (lists.value()) {
        @if (visible().length) {
          <ul class="rows" role="list" aria-label="Conversaciones">
            @for (row of visible(); track row.kind + row.id) {
              <li>
                <a class="row" [routerLink]="row.link" [attr.data-kind]="row.kind">
                  <mob-school-crest [name]="row.school.name" [logoUrl]="row.school.logoUrl" [primaryColor]="row.school.primaryColor" />
                  <span class="main">
                    <span class="school">{{ row.school.name }} · {{ row.kind === 'channel' ? 'Canal' : 'Directo' }}</span>
                    <span class="row-title" [class.unread]="row.unread > 0">{{ row.title }}</span>
                    @if (row.context) {
                      <span class="context">{{ row.context }}</span>
                    }
                    @if (row.preview) {
                      <span class="preview">{{ row.preview }}</span>
                    }
                  </span>
                  @if (row.unread > 0) {
                    <span class="count" [attr.aria-label]="row.unread + ' sin leer'">{{ row.unread }}</span>
                  }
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
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando mensajes">
          <div uiSkeleton class="block h-16 w-full"></div>
          <div uiSkeleton class="block h-16 w-full"></div>
          <div uiSkeleton class="block h-16 w-full"></div>
        </div>
      }

      <!-- FR-MOB-003.14: write to a teacher or the school (COM-004). -->
      <a routerLink="/messages/new" class="write" data-testid="write"><ui-icon name="square-pen" /> Escribir</a>
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding-top: 1.25rem;
      /* Room for *Escribir* over the last row. */
      padding-bottom: 4.5rem;
    }
    .write {
      position: fixed;
      right: 1rem;
      bottom: calc(env(safe-area-inset-bottom) + 4.75rem);
      z-index: 9;
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 3.25rem;
      padding: 0 1.25rem;
      border-radius: 9999px;
      background: var(--ui-action);
      color: var(--ui-action-content);
      font-weight: 600;
      text-decoration: none;
      box-shadow: var(--ui-shadow-float);
    }
    .title {
      margin: 0 1rem;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .filters {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .seg {
      display: flex;
      margin: 0 1rem;
      border: 1px solid var(--ui-line);
      border-radius: 9999px;
      overflow: hidden;
    }
    .seg-btn {
      flex: 1;
      min-height: 2.5rem;
      border: 0;
      background: var(--ui-surface-1);
      color: inherit;
      font: inherit;
      font-size: 0.875rem;
    }
    .seg-btn[aria-pressed='true'] {
      background: var(--ui-action);
      color: var(--color-primary-content);
      font-weight: 600;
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
      white-space: nowrap;
    }
    .chip[aria-pressed='true'] {
      border-color: var(--ui-action);
      color: var(--ui-action);
      font-weight: 600;
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .rows > li {
      border-bottom: 1px solid var(--ui-line);
    }
    .row {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      min-height: 4rem;
      padding: 0.75rem 1rem;
      color: inherit;
      text-decoration: none;
      --crest-size: 2.5rem;
    }
    .main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .school {
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .row-title {
      font-weight: 500;
    }
    .unread {
      font-weight: 700;
    }
    .context {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .preview {
      font-size: 0.875rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .count {
      flex: none;
      min-width: 1.5rem;
      height: 1.5rem;
      padding: 0 0.375rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-action);
      color: var(--color-primary-content);
      font-size: 0.75rem;
      font-weight: 700;
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class Messages {
  readonly #http = inject(HttpClient);
  readonly #schools = inject(MySchools);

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

  constructor() {
    void inject(Unread).refresh();
  }
}

function schoolKey(r: MessageRow): string {
  return r.school.id ?? `org:${r.school.name}`;
}
