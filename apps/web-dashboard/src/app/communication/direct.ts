import {
  Alert,
  Avatar,
  AvatarStack,
  Badge,
  BadgeTone,
  Button,
  EmptyState,
  Icon,
  MentionTrigger,
  MessageBubble,
  PageHeader,
  Skeleton,
  Spinner,
  Composer,
  ThreadScrollPane,
  Toast,
  UiInput,
  UiSelect,
  UiTab,
  UiTabCount,
  UiTabList,
  UiTabs,
  normalizeSearch,
  PersonRow,
  Sheet,
} from '#/ui';
import {
  DirectConversationDetail,
  DirectConversationSummary,
  DirectInboxSchool,
  DirectRecipient,
  DirectTeacher,
  PARENT_INBOX_STATUS_LABELS,
  ParentInboxStatusKey,
} from '@/shared';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, linkedSignal, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import Auth from '../auth/auth';
import { errorMessage } from './channel-form';
import { injectAssignmentMentions } from './assignment-mention-source';
import { CommunicationApi } from './communication-api';
import { ParentContext } from '../parent/parent-context.service';
import { DirectDetails, mediaQuery, readDetailsOpen, writeDetailsOpen } from './direct-details';
import { counterpartFace, senderFace, studentChip, studentFace, threadRuns } from './direct-faces';
import { DirectPreferencesDialog } from './direct-preferences-dialog';
import { DirectReportDialog } from './direct-report-dialog';

const API = '/api/v1/communication';
const REFRESH_MS = 15_000;

export const DIRECT_FILTERS = ['all', 'unread', 'toAnswer'] as const;
export type DirectFilter = (typeof DIRECT_FILTERS)[number];
const DIRECT_FILTER_LABELS: Record<DirectFilter, string> = { all: 'Todas', unread: 'Sin leer', toAnswer: 'Por responder' };
const DIRECT_FILTER_EMPTY: Record<DirectFilter, string> = {
  all: 'Aún no hay conversaciones.',
  unread: 'Nada sin leer',
  toAnswer: 'Nada por responder',
};

/** FR .6: Sin leer holds the conversations with unread messages; Por responder those whose last message came from the other side. */
function inDirectFilter(c: DirectConversationSummary, f: DirectFilter): boolean {
  if (f === 'unread') return c.unread > 0;
  if (f === 'toAnswer') return c.lastFromCounterpart;
  return true;
}

function directFilterCounts(rows: DirectConversationSummary[]): Record<DirectFilter, number> {
  return { all: rows.length, unread: rows.filter((c) => inDirectFilter(c, 'unread')).length, toAnswer: rows.filter((c) => inDirectFilter(c, 'toAnswer')).length };
}

/** FR .6: the search looks in the person's name, the student's, the subject and the inbox category, ignoring case and accents. */
function matchesDirectSearch(c: DirectConversationSummary, term: string): boolean {
  const needle = normalizeSearch(term);
  if (!needle) return true;
  return [c.counterpart.name, c.student?.name, c.subject, c.category].some((text) => !!text && normalizeSearch(text).includes(needle));
}

/** `GET /api/v1/home/parent/children` (HOM-001 FR .18): the parent's linked children. */
type ParentChildren = { defaultStudentId: string | null; children: { studentId: string; name: string }[] };

/**
 * COM-003 direct messages (FR .12–.14): staff ↔ parent, one to one. Staff start conversations with
 * parents; since COM-004-S01 parents also start them with their children's teachers. Students never
 * reach this page (route needs COMMUNICATION_DIRECT, API refuses them).
 */
@Component({
  selector: 'app-direct',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Alert,
    Avatar,
    AvatarStack,
    PageHeader,
    RouterLink,
    Badge,
    Button,
    Icon,
    PersonRow,
    Skeleton,
    Spinner,
    UiTabs,
    UiTabList,
    UiTab,
    UiTabCount,
    EmptyState,
    MessageBubble,
    MentionTrigger,
    Composer,
    ThreadScrollPane,
    UiInput,
    UiSelect,
    FormsModule,
    DatePipe,
    Sheet,
    DirectDetails,
    DirectReportDialog,
    DirectPreferencesDialog,
  ],
  template: `
    <lib-page-header
      [breadcrumbs]="[{ label: 'Inicio', link: '/' }, { label: 'Mensajes directos' }]"
      title="Mensajes directos"
      [subtitle]="isStaff() ? 'Conversaciones uno a uno con acudientes.' : 'Conversaciones con el personal y los docentes de la escuela.'"
      [actionLabel]="canStart() ? 'Nuevo mensaje' : undefined"
      actionIcon="plus"
      (action)="picking.set(true)"
    />

    <div class="relative flex flex-col lg:flex-row gap-4 lg:h-[calc(100vh-12rem)]">
      <!-- COM-006 FR .5: from 1024 px the list and the conversation sit side by side; below it they alternate on the same routes. -->
      <aside
        class="lg:w-80 shrink-0 border border-line rounded-lg flex-col bg-surface-1 min-h-0"
        [class]="showConversation() ? 'hidden lg:flex' : 'flex'"
        aria-label="Conversaciones"
      >
        @if (isTeacher()) {
          <!-- COM-006 FR .9: the preferences open in a dialog; the profile form keeps the same fields (Q5). -->
          <div class="p-2 border-b border-line flex justify-end">
            <button uiButton variant="ghost" size="sm" type="button" data-testid="preferences-button" (click)="preferencesOpen.set(true)">
              <ui-icon name="settings" /> Preferencias
            </button>
          </div>
        }
        @if (rows(); as all) {
          @if (all.length) {
            <!-- COM-006 FR .6: search by person, student or subject, and the Todas · Sin leer · Por responder filter. -->
            <div class="p-2 grid gap-2 border-b border-line">
              <input
                uiInput
                type="search"
                data-testid="direct-search"
                [attr.aria-label]="searchLabel()"
                [placeholder]="searchLabel()"
                [ngModel]="search()"
                (ngModelChange)="search.set($event)"
              />
              <div uiTabs class="overflow-x-auto">
                <div uiTabList variant="pill" [selectedTab]="filter()" (selectedTabChange)="setFilter($event)" aria-label="Filtrar conversaciones">
                  @for (f of filters; track f) {
                    <button uiTab [value]="f">
                      {{ filterLabels[f] }}
                      <span uiTabCount [tone]="f !== 'all' && counts()[f] > 0 ? 'new' : 'neutral'">{{ counts()[f] }}</span>
                    </button>
                  }
                </div>
              </div>
            </div>
          }
          <ul class="flex-1 overflow-y-auto p-2 grid content-start gap-1">
            @for (c of visible(); track c.id) {
              <li>
                <a
                  uiPersonRow
                  [routerLink]="['/communication/direct', c.id]"
                  [selected]="c.id === id()"
                  [name]="c.counterpart.name"
                  [subtitle]="c.subject ? c.subject + (c.category ? ' · ' + c.category : '') : null"
                  [detail]="c.student ? 'Sobre ' + c.student.name : null"
                  [preview]="c.lastMessagePreview"
                  [time]="c.lastMessageAt | date: 'short'"
                  [unread]="c.unread"
                >
                  <!-- COM-006 FR .1–.3: the counterpart's avatar (the crest for a parent's inbox row), the student on its corner. -->
                  <ui-avatar-stack>
                    @let face = rowFace(c);
                    <ui-avatar [name]="face.name" [src]="face.src" [color]="face.color" [shape]="face.shape" [size]="40" />
                    @if (c.student; as s) {
                      @let sf = studentFaceOf(s);
                      <ui-avatar corner [name]="sf.name" [src]="sf.src" [color]="sf.color" [size]="20" />
                    }
                  </ui-avatar-stack>
                  @if (c.kind === 'SCHOOL_INBOX') {
                    <ui-icon slot="accessory" name="school" />
                  }
                  @if (c.inboxStatus) {
                    <span slot="status" uiBadge size="sm" [tone]="statusTone[c.inboxStatus]">{{ statusLabel[c.inboxStatus] }}</span>
                  }
                </a>
              </li>
            } @empty {
              <li class="text-center text-sm text-ink-muted py-6" data-testid="direct-list-empty">{{ emptyText() }}</li>
            }
          </ul>
        } @else if (list.error()) {
          <div class="p-2">
            <lib-empty-state
              title="No se pudieron cargar las conversaciones"
              description="Revisa tu conexión e inténtalo de nuevo."
              icon="circle-alert"
              color="warning"
              actionLabel="Reintentar"
              (action)="list.reload()"
            />
          </div>
        } @else {
          <ul class="flex-1 p-2 grid content-start gap-1" aria-label="Cargando conversaciones" aria-busy="true" data-testid="direct-list-skeleton">
            @for (n of [1, 2, 3, 4, 5]; track n) {
              <li class="flex items-start gap-2 px-3 py-2">
                <span uiSkeleton class="block size-10 shrink-0 rounded-full"></span>
                <span class="flex flex-1 flex-col gap-2">
                  <span uiSkeleton class="block h-4 w-2/3 rounded"></span>
                  <span uiSkeleton class="block h-3 w-1/2 rounded"></span>
                  <span uiSkeleton class="block h-3 w-5/6 rounded"></span>
                </span>
              </li>
            }
          </ul>
        }
      </aside>

      <section
        class="flex-1 border border-line rounded-lg flex-col bg-surface-1 min-w-0 min-h-96"
        [class]="showConversation() ? 'flex' : 'hidden lg:flex'"
      >
        @if (id() && !picking()) {
          <!-- Below 1024 px the conversation replaces the list: a way back. -->
          <div class="p-2 border-b border-line lg:hidden">
            <a uiButton variant="ghost" size="sm" routerLink="/communication/direct" data-testid="back-to-list">
              <ui-icon name="arrow-left" /> Conversaciones
            </a>
          </div>
        }
        @if (picking() && isParent()) {
          <!-- COM-004 FR .1–.2: the parent picks a child, then one of the child's teachers, and writes. -->
          <div class="p-4 grid gap-4 content-start overflow-y-auto" data-testid="parent-new-message">
            <div class="flex items-center justify-between gap-2">
              <h2 class="type-label text-ink-strong">Nuevo mensaje</h2>
              <button uiButton variant="ghost" size="sm" type="button" (click)="cancelPicking()">Cancelar</button>
            </div>
            @if (children().length > 1) {
              <div class="grid gap-2">
                <p class="text-sm font-medium text-ink-strong">¿Sobre quién?</p>
                <div class="flex flex-wrap gap-2" role="group" aria-label="Acudido">
                  @for (ch of children(); track ch.studentId) {
                    <button
                      uiButton
                      size="sm"
                      type="button"
                      [variant]="ch.studentId === childId() ? 'primary' : 'secondary'"
                      [attr.aria-pressed]="ch.studentId === childId()"
                      (click)="chooseChild(ch.studentId)"
                    >
                      {{ ch.name }}
                    </button>
                  }
                </div>
              </div>
            }
            @if (childrenRes.isLoading() || teachers.isLoading()) {
              <div class="flex justify-center py-4"><span uiSpinner size="sm"></span></div>
            } @else if (!childId()) {
              <p class="text-sm text-ink-muted">No tienes acudidos vinculados.</p>
            } @else if (teachers.error()) {
              <p class="text-sm text-ink-muted">No puedes escribir a los docentes de este acudido.</p>
            } @else {
              <div class="grid gap-2">
                <p class="text-sm font-medium text-ink-strong">¿A quién?</p>
                <!-- COM-004 FR .7: the school inbox, for general questions (BR .4: only once it has a handler). -->
                @for (sch of inboxSchools.value() ?? []; track sch.id) {
                  <button
                    type="button"
                    class="w-full text-left rounded-lg border px-3 py-2 transition-colors hover:bg-surface-2"
                    [class.border-action]="toSchool()"
                    [class.bg-action-subtle]="toSchool()"
                    [class.border-line]="!toSchool()"
                    [attr.aria-pressed]="toSchool()"
                    (click)="chooseSchool()"
                  >
                    <span class="flex items-center gap-1 font-medium text-ink-strong">
                      <ui-icon name="school" /> Personal de la escuela · {{ sch.name }}
                    </span>
                    <span class="block text-xs text-ink-muted mt-1">
                      Para preguntas generales: pagos, documentos, horarios, transporte…
                    </span>
                  </button>
                }
                <ul class="grid gap-2" aria-label="Docentes">
                  @for (t of teachers.value() ?? []; track t.userId) {
                    <li>
                      <button
                        type="button"
                        class="w-full text-left rounded-lg border px-3 py-2 transition-colors hover:bg-surface-2"
                        [class.border-action]="t.userId === teacherUserId()"
                        [class.bg-action-subtle]="t.userId === teacherUserId()"
                        [class.border-line]="t.userId !== teacherUserId()"
                        [attr.aria-pressed]="t.userId === teacherUserId()"
                        (click)="chooseTeacher(t.userId)"
                      >
                        <span class="block font-medium text-ink-strong">{{ t.name }}</span>
                        @if (t.officeHours) {
                          <span class="flex items-center gap-1 text-xs text-ink-muted mt-1">
                            <ui-icon name="clock" /> {{ t.officeHours }}
                          </span>
                        }
                        <span class="flex flex-wrap gap-1 mt-1">
                          @if (t.homeroomOf) {
                            <span uiBadge tone="info" size="sm">Consejero/a de {{ t.homeroomOf }}</span>
                          }
                          @for (course of t.courses; track course) {
                            <span uiBadge tone="neutral" size="sm">{{ course }}</span>
                          }
                        </span>
                      </button>
                    </li>
                  } @empty {
                    <li class="text-sm text-ink-muted">Este acudido aún no tiene docentes con cuenta.</li>
                  }
                </ul>
              </div>
              @if (teacherUserId() || toSchool()) {
                <form
                  class="grid gap-2"
                  (submit)="startNew($event)"
                  [attr.aria-label]="toSchool() ? 'Mensaje a la escuela' : 'Mensaje al docente'"
                >
                  @if (toSchool()) {
                    <!-- COM-004 FR .7: the category is required. -->
                    <select
                      uiSelect
                      name="category"
                      aria-label="Categoría"
                      [ngModel]="categoryId()"
                      (ngModelChange)="categoryId.set($event)"
                    >
                      <option value="" disabled>Categoría…</option>
                      @for (k of schoolCategories(); track k.id) {
                        <option [value]="k.id">{{ k.name }}</option>
                      }
                    </select>
                    <input
                      uiInput
                      name="subject"
                      aria-label="Asunto"
                      placeholder="Asunto (por ejemplo: Certificado de notas)"
                      maxlength="120"
                      [ngModel]="subject()"
                      (ngModelChange)="subject.set($event)"
                    />
                  }
                  <textarea
                    uiInput
                    rows="4"
                    name="body"
                    aria-label="Mensaje"
                    placeholder="Escribe tu mensaje…"
                    [uiMentionTrigger]="mentions()"
                    [ngModel]="draft()"
                    (ngModelChange)="draft.set($event)"
                  ></textarea>
                  @if (mentions(); as source) {
                    <p class="text-xs text-ink-muted">{{ source.hint }}</p>
                  }
                  @if (!toSchool()) {
                    <!-- COM-004 FR .6 / Q7: what to expect; informational only. -->
                    <p class="text-xs text-ink-muted">
                      {{ selectedTeacher()?.officeHours ? 'Horario de atención: ' + selectedTeacher()?.officeHours : 'Los docentes responden en horario escolar.' }}
                    </p>
                  }
                  <div class="flex justify-end">
                    <button uiButton variant="primary" size="sm" type="submit" [disabled]="!canSend() || starting()">
                      <ui-icon name="send" /> Enviar
                    </button>
                  </div>
                </form>
              }
            }
          </div>
        } @else if (picking()) {
          <div class="p-4 grid gap-3 content-start overflow-y-auto">
            <div class="flex items-center justify-between gap-2">
              <h2 class="type-label text-ink-strong">Nuevo mensaje</h2>
              <button uiButton variant="ghost" size="sm" type="button" (click)="picking.set(false)">Cancelar</button>
            </div>
            <input
              uiInput
              type="search"
              aria-label="Buscar estudiante o acudiente"
              placeholder="Buscar estudiante o acudiente…"
              [ngModel]="query()"
              (ngModelChange)="query.set($event)"
            />
            @if (recipients.isLoading()) {
              <div class="flex justify-center py-4"><span uiSpinner size="sm"></span></div>
            } @else {
              <ul class="grid gap-2">
                @for (r of recipients.value() ?? []; track r.student.id) {
                  <li class="rounded-lg border border-line p-3">
                    <p class="font-medium text-ink-strong">
                      {{ r.student.name }}
                      @if (r.student.group) {
                        <span class="text-xs text-ink-muted"> · {{ r.student.group }}</span>
                      }
                    </p>
                    <div class="flex flex-wrap gap-2 mt-2">
                      @for (p of r.parents; track p.id) {
                        <button uiButton variant="secondary" size="sm" type="button" [disabled]="starting()" (click)="start(p.id, r.student.id)">
                          <ui-icon name="message-circle" /> {{ p.name }}
                        </button>
                      }
                    </div>
                  </li>
                } @empty {
                  <li class="text-sm text-ink-muted">No hay acudientes con cuenta que coincidan.</li>
                }
              </ul>
            }
          </div>
        } @else if (id()) {
          @if (conversation.isLoading() && !conversation.hasValue()) {
            <div class="flex justify-center py-12"><span uiSpinner></span></div>
          } @else if (conversation.error()) {
            <div class="p-4">
              <lib-empty-state title="Conversación no disponible" icon="circle-alert" color="warning" />
            </div>
          } @else if (conversation.value(); as c) {
            <header class="p-3 border-b border-line">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="flex items-start gap-3 min-w-0">
                  @let hf = rowFace(c);
                  <ui-avatar [name]="hf.name" [src]="hf.src" [color]="hf.color" [shape]="hf.shape" [size]="44" />
                  <div class="min-w-0">
                  <h2 class="font-semibold text-ink-strong">
                    {{ c.counterpart.name }}{{ c.kind === 'SCHOOL_INBOX' && c.school ? ' · ' + c.school.name : '' }}
                  </h2>
                  @if (c.subject) {
                    <p class="text-sm text-ink-strong">{{ c.subject }}{{ c.category ? ' · ' + c.category : '' }}</p>
                  }
                  <!-- COM-004 FR .8: never who; only how it's going. -->
                  @if (c.inboxStatus) {
                    <span uiBadge size="sm" data-testid="inbox-status" [tone]="statusTone[c.inboxStatus]">
                      {{ statusLabel[c.inboxStatus] }}
                    </span>
                  }
                  @if (c.student; as s) {
                    <!-- COM-006 FR .2: the child the conversation is about, with their group. -->
                    <p class="inline-flex items-center gap-1.5 text-sm text-ink-muted" data-testid="student-chip">
                      @let sf = studentFaceOf(s);
                      <ui-avatar [name]="sf.name" [src]="sf.src" [color]="sf.color" [size]="20" />
                      {{ chip(s) }}
                    </p>
                  }
                  </div>
                </div>
                <!-- COM-006 FR .7: Detalles opens the side panel (a sheet below 1024 px). -->
                <div class="flex items-center gap-2">
                  @if (c.reported) {
                    <span uiBadge tone="warning" size="sm" data-testid="reported-badge"><ui-icon name="flag" /> Reportada</span>
                  }
                  <button
                    uiButton
                    variant="ghost"
                    size="sm"
                    type="button"
                    data-testid="details-toggle"
                    aria-controls="direct-details"
                    [attr.aria-expanded]="detailsExpanded()"
                    (click)="toggleDetails()"
                  >
                    <ui-icon name="info" /> Detalles
                  </button>
                </div>
              </div>
            </header>
            <lib-thread-scroll-pane [itemCount]="c.messages.length" [lastIsMine]="lastIsMine()" [resetKey]="c.id">
              @for (item of runs(); track item.message.id) {
                @let m = item.message;
                <!-- COM-006 FR .1: the other side's avatar and name once per run; the caller's own messages have none. -->
                <div class="flex items-start gap-2" [class.mt-2]="item.firstOfRun">
                  @if (!m.mine) {
                    @if (item.firstOfRun && m.sender; as sender) {
                      @let sf = senderFaceOf(sender, c.school);
                      <ui-avatar [name]="sf.name" [src]="sf.src" [color]="sf.color" [shape]="sf.shape" [size]="32" />
                    } @else {
                      <span class="size-8 shrink-0" aria-hidden="true"></span>
                    }
                  }
                  <lib-message-bubble
                    class="min-w-0 flex-1"
                    [body]="m.body"
                    [mentions]="m.mentions"
                    [senderName]="item.firstOfRun ? (m.sender?.name ?? '') : ''"
                    [sentAt]="(m.createdAt | date: 'short') + (m.mine && m.readByCounterpart ? ' · Leído' : '')"
                    [mine]="m.mine"
                  />
                </div>
              } @empty {
                <p class="text-sm text-ink-muted text-center py-6">
                  {{ c.side === 'STAFF' ? 'Escribe el primer mensaje.' : 'Sin mensajes todavía.' }}
                </p>
              }
            </lib-thread-scroll-pane>
            @if (c.open) {
              @if (c.officeHours) {
                <p class="px-3 pt-2 text-xs text-ink-muted flex items-center gap-1" data-testid="office-hours">
                  <ui-icon name="clock" /> Horario de atención: {{ c.officeHours }}
                </p>
              }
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
            } @else {
              <!-- COM-004 FR .4, BR .11: closed when the teacher no longer teaches the child. -->
              <div class="p-3 border-t border-line">
                <div uiAlert tone="warning" data-testid="direct-closed">
                  @if (c.kind === 'SCHOOL_INBOX') {
                    Esta conversación está cerrada: ya no tienes acudidos activos en {{ c.school?.name }}.
                  } @else if (c.side === 'PARENT') {
                    Esta conversación está cerrada: {{ c.counterpart.name }} ya no es docente de {{ c.student?.name }}.
                  } @else {
                    Esta conversación está cerrada: ya no eres docente de {{ c.student?.name }}.
                  }
                </div>
              </div>
            }
          }
        } @else {
          <div class="p-4">
            <lib-empty-state
              title="Elige una conversación"
              [description]="isStaff() ? 'O empieza una nueva con un acudiente.' : 'O escribe a un docente o a la escuela.'"
              icon="message-circle"
              [actionLabel]="canStart() ? 'Nuevo mensaje' : undefined"
              (action)="picking.set(true)"
            />
          </div>
        }
      </section>

      @if (!picking() && conversation.value(); as c) {
        <!--
          COM-006 FR .7: from 1024 px Detalles is a 300 px panel to the right of the thread. From 1280 px it
          sits beside the thread; between 1024 and 1279 px (the thread would be squeezed under ~360 px) it
          overlays the thread's right edge instead. Below 1024 px it is a sheet (below).
        -->
        @if (wide() && panelOpen()) {
          <div
            id="direct-details"
            role="region"
            aria-label="Detalles de la conversación"
            data-testid="details-panel"
            class="absolute inset-y-0 right-0 z-10 flex w-75 flex-col overflow-y-auto rounded-lg border border-line bg-surface-1 shadow-lg xl:static xl:z-auto xl:shrink-0 xl:shadow-none"
          >
            <div class="flex items-center justify-between gap-2 border-b border-line py-1 ps-4 pe-2">
              <h2 class="type-label text-ink-strong">Detalles</h2>
              <button uiButton variant="ghost" size="sm" type="button" iconOnly aria-label="Cerrar detalles" (click)="toggleDetails()">
                <ui-icon name="x" />
              </button>
            </div>
            <app-direct-details [conversation]="c" (report)="reportOpen.set(true)" />
          </div>
        }
      }
    </div>

    @if (!picking() && conversation.value(); as c) {
      <!-- Below 1024 px: the same content in a sheet (BR .4); its content exists only while it is open, so ids and tests find one copy. -->
      @if (!wide()) {
        <ui-sheet title="Detalles" size="expandable" [open]="sheetOpen()" (closed)="sheetOpen.set(false)">
          @if (sheetOpen()) {
            <div id="direct-details" data-testid="details-sheet">
              <app-direct-details [conversation]="c" (report)="reportOpen.set(true)" />
            </div>
          }
        </ui-sheet>
      }
      <app-direct-report [conversationId]="c.id" [(open)]="reportOpen" (reported)="onReported()" (closed)="onReportClosed()" />
    }
    @if (isTeacher()) {
      <app-direct-preferences [(open)]="preferencesOpen" />
    }
  `,
})
export default class Direct {
  #api = inject(CommunicationApi);
  #auth = inject(Auth);
  #router = inject(Router);
  #toast = inject(Toast);

  /** Route param on /communication/direct/:id. */
  readonly id = input<string>();

  #ctx = inject(ParentContext);

  readonly isStaff = computed(() => !this.#auth.isParent() && !this.#auth.isStudent());
  /** COM-004 FR .8. */
  readonly statusLabel = PARENT_INBOX_STATUS_LABELS;
  readonly statusTone: Record<ParentInboxStatusKey, BadgeTone> = { RECEIVED: 'neutral', IN_PROGRESS: 'info', RESOLVED: 'success' };
  readonly isParent = computed(() => this.#auth.isParent());
  /** COM-004: staff start conversations with parents, and parents with their children's teachers. */
  readonly canStart = computed(() => this.isStaff() || this.isParent());
  // ── COM-004-S07: the preferences link to the teacher's own form (PPL-003-S04) ──
  readonly isTeacher = computed(() => this.#auth.isTeacher());
  readonly picking = signal(false);
  readonly query = signal('');
  readonly starting = signal(false);
  readonly sending = signal(false);
  /** The reply box: cleared only after the server saved; a failure keeps the draft and shows here. */
  readonly replyDraft = signal('');
  readonly sendError = signal<string | null>(null);
  // ── COM-006-S04: Detalles, Reportar and Preferencias (FR .7–.9, .11) ──
  readonly reportOpen = signal(false);
  readonly preferencesOpen = signal(false);
  /** From 1024 px Detalles is a panel; below it, a sheet. */
  protected readonly wide = mediaQuery('(min-width: 1024px)');
  /** From 1280 px the panel starts open when the user never chose (FR .7). */
  readonly #xl = mediaQuery('(min-width: 1280px)');
  /** What the user chose this visit; `null` until they do. */
  readonly #panelChoice = signal<boolean | null>(null);
  readonly #userId = computed(() => {
    const u = this.#auth.user() as { id?: string; userId?: string } | null;
    return u?.id ?? u?.userId ?? null;
  });
  /** The panel: this visit's choice, else the one stored for this user, else open from 1280 px. */
  readonly panelOpen = computed(() => this.#panelChoice() ?? readDetailsOpen(this.#userId()) ?? this.#xl());
  /** The sheet below 1024 px opens fresh each time; it is not remembered. */
  readonly sheetOpen = signal(false);
  #justReported = false;
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly detailsExpanded = computed(() => (this.wide() ? this.panelOpen() : this.sheetOpen()));

  /**
   * The conversations. No `defaultValue`: without one the first load and a failed load are told apart
   * from an empty inbox (COM-006 §7). Polling reloads keep the rows on screen.
   */
  readonly list = httpResource<DirectConversationSummary[]>(() => `${API}/direct`);
  /** The last rows loaded, kept while a reload runs or fails; `null` until the first load. */
  readonly rows = linkedSignal<DirectConversationSummary[] | undefined, DirectConversationSummary[] | null>({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (loaded, previous) => loaded ?? previous?.value ?? null,
  });

  // ── COM-006-S03: search and filter the list (FR .6) ──
  readonly search = signal('');
  readonly filter = signal<DirectFilter>('all');
  protected readonly filters = DIRECT_FILTERS;
  protected readonly filterLabels = DIRECT_FILTER_LABELS;
  /** The page shows one conversation at a time below 1024 px. */
  protected readonly showConversation = computed(() => !!this.id() || this.picking());
  protected readonly searchLabel = computed(() => (this.isStaff() ? 'Buscar acudiente o estudiante' : 'Buscar docente o asunto'));
  /** Counts over the whole list; the search doesn't change them (as in the channels list). */
  readonly counts = computed(() => directFilterCounts(this.rows() ?? []));
  readonly visible = computed(() => {
    const term = this.search().trim();
    return (this.rows() ?? []).filter((c) => inDirectFilter(c, this.filter()) && matchesDirectSearch(c, term));
  });
  readonly emptyText = computed(() => {
    const term = this.search().trim();
    if (term) return `Ninguna conversación coincide con «${term}»`;
    if (!(this.rows() ?? []).length) return 'Aún no hay conversaciones.';
    return DIRECT_FILTER_EMPTY[this.filter()];
  });

  setFilter(value: string | undefined) {
    if (value && (DIRECT_FILTERS as readonly string[]).includes(value)) this.filter.set(value as DirectFilter);
  }

  readonly conversation = httpResource<DirectConversationDetail>(() => {
    const id = this.id();
    return id ? `${API}/direct/${id}` : undefined;
  });

  /** COM-006 FR .1: the thread's messages with the first of each run of the other side's. */
  readonly runs = computed(() => threadRuns(this.conversation.value()?.messages ?? []));
  protected readonly rowFace = counterpartFace;
  protected readonly studentFaceOf = studentFace;
  protected readonly senderFaceOf = senderFace;
  protected readonly chip = studentChip;

  readonly lastIsMine = computed(() => {
    const messages = this.conversation.value()?.messages ?? [];
    return !!messages[messages.length - 1]?.mine;
  });

  // ── COM-004-S01: parent → teacher ──
  readonly childrenRes = httpResource<ParentChildren>(() =>
    this.isParent() && this.picking() ? '/api/v1/home/parent/children' : undefined,
  );
  readonly children = computed(() => this.childrenRes.value()?.children ?? []);
  readonly #chosenChild = signal<string | null>(null);
  /** The chosen child, else the shared switcher's child, else the parent home's default. */
  readonly childId = computed(() => {
    const list = this.children();
    const has = (id: string | null | undefined) => !!id && list.some((c) => c.studentId === id);
    const chosen = this.#chosenChild();
    if (has(chosen)) return chosen;
    const ctx = this.#ctx.selectedChild()?.studentId;
    if (has(ctx)) return ctx as string;
    return this.childrenRes.value()?.defaultStudentId ?? list[0]?.studentId ?? null;
  });
  readonly teachers = resource({
    params: () => {
      const studentId = this.isParent() && this.picking() ? this.childId() : null;
      return studentId ? { studentId } : undefined;
    },
    loader: ({ params }): Promise<DirectTeacher[]> => this.#api.directTeachers(params.studentId),
  });
  readonly teacherUserId = signal<string | null>(null);
  readonly selectedTeacher = computed(() => (this.teachers.value() ?? []).find((t) => t.userId === this.teacherUserId()) ?? null);
  readonly draft = signal('');
  /** ACA-003 FR .8, BR .11: `#` suggestions, ranked by the child the conversation is about. */
  protected readonly mentions = injectAssignmentMentions(() => {
    if (this.picking()) return { studentId: this.childId(), schoolId: this.inboxSchools.value()?.[0]?.id };
    const c = this.conversation.value();
    return { studentId: c?.student?.id, schoolId: c?.school?.id };
  });
  // ── COM-004-S02: parent → school inbox ──
  readonly inboxSchools = resource({
    params: () => {
      const studentId = this.isParent() && this.picking() ? this.childId() : null;
      return studentId ? { studentId } : undefined;
    },
    loader: ({ params }): Promise<DirectInboxSchool[]> => this.#api.inboxSchools(params.studentId),
  });
  readonly toSchool = signal(false);
  readonly subject = signal('');
  /** COM-004 FR .7: the school's active categories; the parent picks one. */
  readonly categoryId = signal('');
  readonly schoolCategories = computed(() => this.inboxSchools.value()?.[0]?.categories ?? []);
  readonly canSend = computed(() => {
    if (!this.draft().trim()) return false;
    if (!this.toSchool()) return !!this.teacherUserId();
    const subject = this.subject().trim();
    return !!this.categoryId() && subject.length >= 3 && subject.length <= 120;
  });

  readonly recipients = resource({
    params: () => (this.picking() && this.isStaff() ? { q: this.query().trim() } : undefined),
    loader: async ({ params, abortSignal }): Promise<DirectRecipient[]> => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (abortSignal.aborted) return [];
      return this.#api.recipients(params.q);
    },
  });

  constructor() {
    // Opening a conversation marks it read on the server; refresh the list and the sidebar badge.
    effect(() => {
      if (this.conversation.hasValue()) {
        this.list.reload();
        this.#api.refreshUnread();
      }
    });
    effect(() => {
      if (this.id()) this.picking.set(false);
    });
    const timer = setInterval(() => {
      this.list.reload();
      if (this.id()) this.conversation.reload();
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async start(parentUserId: string, studentId: string) {
    this.starting.set(true);
    try {
      const c = await this.#api.startDirect(parentUserId, studentId);
      this.picking.set(false);
      this.query.set('');
      this.list.reload();
      this.#router.navigate(['/communication/direct', c.id]);
    } catch (e) {
      this.#toast.showError(errorMessage(e));
    } finally {
      this.starting.set(false);
    }
  }

  chooseChild(studentId: string) {
    this.#chosenChild.set(studentId);
    this.teacherUserId.set(null);
    this.toSchool.set(false);
    this.categoryId.set('');
  }

  chooseTeacher(userId: string) {
    this.teacherUserId.set(userId);
    this.toSchool.set(false);
  }

  chooseSchool() {
    this.toSchool.set(true);
    this.teacherUserId.set(null);
  }

  cancelPicking() {
    this.picking.set(false);
    this.teacherUserId.set(null);
    this.toSchool.set(false);
    this.subject.set('');
    this.categoryId.set('');
    this.draft.set('');
  }

  /**
   * COM-004 FR .2: start or reopen the conversation with the chosen teacher; FR .7: or start a new
   * one with the school's inbox. Either way with the first message.
   */
  async startNew(event: Event) {
    event.preventDefault();
    const teacherUserId = this.teacherUserId();
    const studentId = this.childId();
    const body = this.draft().trim();
    if (!this.canSend() || !studentId) return;
    this.starting.set(true);
    try {
      const c = this.toSchool()
        ? await this.#api.startInbox(studentId, this.categoryId(), this.subject().trim(), body)
        : await this.#api.startTeacherDirect(teacherUserId as string, studentId, body);
      this.cancelPicking();
      this.list.reload();
      this.#router.navigate(['/communication/direct', c.id]);
    } catch (e) {
      this.#toast.showError(errorMessage(e));
    } finally {
      this.starting.set(false);
    }
  }

  toggleDetails() {
    if (!this.wide()) {
      this.sheetOpen.update((v) => !v);
      return;
    }
    const next = !this.panelOpen();
    this.#panelChoice.set(next);
    writeDetailsOpen(this.#userId(), next);
  }

  /** FR .8: the report is saved: the header shows *Reportada* and the report button goes. */
  onReported() {
    this.#justReported = true;
    this.conversation.reload();
  }

  /**
   * FR .11: focus returns to the control that opened the dialog. After a report that control (the report
   * button) is gone, so focus goes to the Detalles button, or to the Detalles sheet's own close button.
   */
  onReportClosed() {
    if (!this.#justReported) return;
    this.#justReported = false;
    const host = this.#host.nativeElement;
    const target = this.wide()
      ? host.querySelector<HTMLElement>('[data-testid=details-toggle]')
      : host.querySelector<HTMLElement>('[data-testid=details-sheet]')?.closest('dialog')?.querySelector<HTMLElement>('button[aria-label="Cerrar"]');
    target?.focus();
  }

  async send(body: string) {
    const id = this.id();
    if (!id) return;
    this.sending.set(true);
    this.sendError.set(null);
    try {
      await this.#api.sendDirect(id, body);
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
