import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { courseColorVar } from '#/ui/course-cover';
import { Icon } from '#/ui/icon';
import { UI_ICONS, UiIconName } from '#/ui/icons';
import { Skeleton } from '#/ui/skeleton';
import {
  ASSIGNMENT_TYPE_LABELS,
  DEFAULT_SUBJECT_ICON,
  gradeText,
  isCourseColor,
  ParentAssignmentDetail,
  ParentSubmissionFile,
  workStatusOf,
} from '@/shared';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { teacherAvatar } from '../messages/message-rows';
import { RowAvatar } from '../messages/row-avatar';
import { firstValueFrom } from 'rxjs';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { openExternal } from '../core/external-link';
import { dueDayText, dueRelative, shortDayText } from './assignment-format';
import { refreshable } from '../core/screen-refresh';

/**
 * MOB-003-S08, FR-MOB-003.15: one assignment of one child, as in the design's assignment page: a
 * header in the course's color; the due date for the child's group; the teacher's instructions; the
 * child's submission, which the guardian can open (BR-MOB-003.11); the grade once published; and
 * *Escribir* to the teacher about it.
 */
@Component({
  selector: 'mob-assignment',
  // Links in the teacher's instructions open outside the app (they are the only links that leave it).
  host: { '(click)': 'openLink($event)' },
  imports: [Alert, Badge, Button, Icon, RouterLink, RowAvatar, Skeleton],
  template: `
    <div class="page" data-testid="assignment">
      @if (detail.error()) {
        <div class="plain-bar">
          <a [routerLink]="backLink()" class="back" aria-label="Volver al curso"><ui-icon name="chevron-left" /></a>
        </div>
        <div uiAlert tone="danger" class="mx" role="alert">
          <span>{{ errorText() }}</span>
          @if (canRetry()) {
            <button uiButton variant="ghost" size="sm" type="button" (click)="detail.reload()">Reintentar</button>
          }
        </div>
      } @else if (detail.value(); as a) {
        <header class="head" [style.background-color]="heroColor()" [style.color]="heroInk()">
          <ui-icon [name]="iconName()" class="head-art" aria-hidden="true" />
          <div class="head-bar">
            <a [routerLink]="backLink()" class="head-btn" [attr.aria-label]="'Volver a ' + a.course.subjectName"><ui-icon name="chevron-left" /></a>
            <span class="head-caption">{{ a.course.subjectName }} · {{ firstName() }}</span>
            <span class="head-spacer"></span>
          </div>
          <div class="head-body">
            <div class="head-tags">
              <span class="tag mono" data-testid="assignment-key" aria-label="Clave de la asignación">{{ a.key }}</span>
              <span class="tag">{{ typeLabel() }}</span>
              <span class="tag strong-tag" data-testid="assignment-status">{{ status().label }}</span>
            </div>
            <h1 class="title">{{ a.title }}</h1>
          </div>
        </header>

        <div class="mx lift">
          <div class="box due">
            <span class="due-icon" [attr.data-tone]="status().tone"><ui-icon name="calendar-days" /></span>
            <span class="due-text">
              <span class="caption">Entrega</span>
              <span class="due-day" data-testid="assignment-due">{{ dueDay() }}</span>
              <span class="sub">{{ dueLine() }}</span>
            </span>
          </div>
        </div>

        <div class="sect"><h2 class="h">Instrucciones</h2></div>
        <section class="panel" aria-label="Instrucciones">
          @if (a.details.trim()) {
            <div class="prose" data-testid="assignment-details" [innerHTML]="a.details"></div>
          } @else {
            <p class="prose sub">El docente no agregó instrucciones.</p>
          }
        </section>

        @if (a.requireSubmission) {
          <div class="sect"><h2 class="h">Entrega de {{ firstName() }}</h2></div>
          <section class="panel" aria-label="Entrega" data-testid="assignment-submission">
            @if (a.submission; as s) {
              <button type="button" class="file" (click)="openFile()" [disabled]="opening() || connectivity.offline()">
                <span class="file-icon"><ui-icon name="file-text" /></span>
                <span class="row-main">
                  <span class="strong trunc">{{ s.fileName }}</span>
                  <span class="sub">Entregada el {{ short(s.submittedAt) }} · {{ s.reviewedAt ? 'revisada' : 'por revisar' }}</span>
                </span>
                <ui-icon [name]="opening() ? 'refresh-cw' : 'external-link'" class="muted" />
              </button>
              @if (connectivity.offline()) {
                <p class="note">{{ offlineAction }}</p>
              } @else if (fileFailed()) {
                <p class="note error" role="alert">No se pudo abrir el archivo. Intenta de nuevo.</p>
              }
            } @else {
              <p class="row-plain sub">{{ a.status === 'VENCIDA' ? 'Sin entregar: la fecha ya pasó.' : 'Sin entregar todavía.' }}</p>
            }
          </section>
        }

        <div class="sect"><h2 class="h">Calificación</h2></div>
        <section class="panel" aria-label="Calificación">
          <p class="row-plain" data-testid="assignment-grade">
            @switch (a.status) {
              @case ('CALIFICADA') {
                <span class="grade">{{ score() }}</span>
              }
              @case ('EXENTA') {
                <span uiBadge tone="neutral">Exenta</span>
              }
              @default {
                <span class="sub">Aparecerá cuando el docente la publique.</span>
              }
            }
          </p>
        </section>

        <div class="mx teacher-wrap">
          <div class="box teacher">
            <mob-row-avatar [avatar]="avatarOf(a.course.teacherName)" data-testid="teacher-avatar" />
            <span class="row-main">
              <span class="strong">{{ a.course.teacherName ?? 'Sin docente asignado' }}</span>
              <span class="sub">¿Dudas sobre la tarea?</span>
            </span>
            @if (a.teacherUserId) {
              <a uiButton variant="secondary" size="sm" routerLink="/messages" [queryParams]="writeParams()" data-testid="assignment-write">
                <ui-icon name="message-circle" />
                Escribir
              </a>
            }
          </div>
        </div>
      } @else {
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando tarea">
          <div uiSkeleton class="block h-40 w-full"></div>
          <div uiSkeleton class="block h-16 w-full"></div>
          <div uiSkeleton class="block h-32 w-full"></div>
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      padding-bottom: 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .head {
      position: relative;
      overflow: hidden;
      margin-top: calc(-1 * env(safe-area-inset-top));
      padding: env(safe-area-inset-top) 0 2.75rem;
      border-radius: 0 0 1.75rem 1.75rem;
    }
    .head-art {
      position: absolute;
      right: -1.875rem;
      bottom: -2.125rem;
      font-size: 12.5rem;
      opacity: 0.14;
      pointer-events: none;
    }
    .head-bar {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 3.75rem;
      padding: 1rem 1rem 0.25rem;
    }
    .head-btn,
    .head-spacer {
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
    }
    .head-btn {
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: color-mix(in oklab, currentColor 16%, transparent);
      color: inherit;
      font-size: 1.5rem;
    }
    .head-caption {
      flex: 1;
      min-width: 0;
      text-align: center;
      font-size: 0.75rem;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .head-body {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 0.5rem 1.25rem 0;
    }
    .head-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }
    .tag {
      display: inline-flex;
      align-items: center;
      height: 1.5rem;
      padding: 0 0.625rem;
      border-radius: 9999px;
      background: color-mix(in oklab, currentColor 18%, transparent);
      font-size: 0.75rem;
      font-weight: 600;
    }
    .strong-tag {
      background: var(--ui-surface-1);
      color: var(--ui-ink-strong);
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.625rem;
      line-height: 2rem;
      font-weight: 700;
      color: inherit;
    }
    .lift {
      position: relative;
      margin-top: -1.75rem;
      margin-bottom: 1.25rem;
    }
    .box {
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
    }
    .due {
      display: flex;
      align-items: center;
      gap: 0.875rem;
      padding: 1rem;
      box-shadow: 0 6px 16px color-mix(in oklab, var(--ui-ink-strong) 8%, transparent);
    }
    .due-icon {
      flex: none;
      width: 3rem;
      height: 3rem;
      display: grid;
      place-items: center;
      border-radius: 0.875rem;
      background: var(--ui-surface-2);
      font-size: 1.25rem;
    }
    .due-icon[data-tone='danger'] {
      background: color-mix(in oklab, var(--color-error) 12%, transparent);
      color: var(--color-error);
    }
    .due-icon[data-tone='warning'] {
      background: color-mix(in oklab, var(--color-warning) 16%, transparent);
      color: var(--color-warning-content);
    }
    .due-text,
    .row-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .due-day {
      font-family: var(--font-display);
      font-size: 1.25rem;
      line-height: 1.625rem;
      font-weight: 700;
    }
    .sect {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: 0 1rem 0.5rem;
    }
    .h {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.125rem;
      line-height: 1.5rem;
      font-weight: 500;
    }
    .panel {
      margin-bottom: 1.5rem;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .prose {
      margin: 0;
      padding: 1rem;
      font-size: 0.9375rem;
      line-height: 1.5rem;
      overflow-wrap: anywhere;
    }
    .prose :is(p, ul, ol) {
      margin: 0 0 0.625rem;
    }
    .prose :last-child {
      margin-bottom: 0;
    }
    .prose a {
      color: var(--ui-action);
    }
    .file {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      width: 100%;
      min-height: 3.75rem;
      padding: 0.75rem 1rem;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
    }
    .file-icon {
      flex: none;
      width: 2.5rem;
      height: 2.5rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-surface-2);
      font-size: 1.125rem;
    }
    .row-plain {
      margin: 0;
      display: flex;
      align-items: center;
      min-height: 3.5rem;
      padding: 0.75rem 1rem;
    }
    .note {
      margin: 0;
      padding: 0 1rem 0.75rem;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .error {
      color: var(--color-error);
    }
    .teacher {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 0.75rem 0.75rem 0.875rem;
    }
    .strong {
      font-weight: 600;
    }
    .trunc {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sub,
    .caption {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .caption {
      font-size: 0.75rem;
      font-weight: 500;
    }
    .muted {
      color: var(--ui-ink-muted);
    }
    .grade {
      font-family: var(--font-display);
      font-size: 1.5rem;
      font-weight: 700;
    }
    .plain-bar {
      display: flex;
      align-items: center;
      padding: 0.5rem;
    }
    .back {
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      color: inherit;
      font-size: 1.5rem;
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      padding-top: 1rem;
    }
  `,
})
export class AssignmentPage {
  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.detail);
  }

  readonly #http = inject(HttpClient);
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;

  /** Route parameters (`courses/:studentId/:courseId/assignments/:assignmentId`). */
  readonly studentId = input.required<string>();
  readonly courseId = input.required<string>();
  readonly assignmentId = input.required<string>();

  protected readonly detail = rxResource({
    params: () => ({ studentId: this.studentId(), assignmentId: this.assignmentId() }),
    stream: ({ params }) =>
      this.#http.get<ParentAssignmentDetail>(`/api/v1/home/parent/child/${params.studentId}/assignments/${params.assignmentId}`),
  });

  protected readonly opening = signal(false);
  protected readonly fileFailed = signal(false);

  protected readonly backLink = computed(() => ['/courses', this.studentId(), this.courseId()]);
  readonly #value = computed(() => (this.detail.error() ? undefined : this.detail.value()));
  protected readonly firstName = computed(() => this.#value()?.student.name.split(' ')[0] ?? '');
  protected readonly status = computed(() => {
    const a = this.#value();
    return a ? workStatusOf(a) : { label: '', tone: 'neutral' as const };
  });
  protected readonly typeLabel = computed(() => {
    const type = this.#value()?.type;
    return type ? ASSIGNMENT_TYPE_LABELS[type].label : '';
  });
  protected readonly dueDay = computed(() => {
    const a = this.#value();
    return a ? dueDayText(a.dueAt) : '';
  });
  /** How long is left or how late, and where it is handed in. */
  protected readonly dueLine = computed(() => {
    const a = this.#value();
    if (!a) return '';
    const where = a.requireSubmission ? 'en la plataforma' : 'en clase';
    const handedIn = a.status === 'ENTREGADO' || a.status === 'CALIFICADA' || a.status === 'EXENTA';
    return handedIn ? `Se entrega ${where}` : `${capitalize(dueRelative(a.dueAt, new Date()))} · se entrega ${where}`;
  });
  protected readonly score = computed(() => {
    const score = this.#value()?.score;
    return score === null || score === undefined ? '—' : gradeText(score);
  });
  /** *Escribir* opens Mensajes' Nuevo mensaje sheet on this child and teacher, about this assignment (FR-MOB-003.14, COM-006 FR .13). */
  protected readonly avatarOf = teacherAvatar;
  protected readonly writeParams = computed(() => {
    const a = this.#value();
    return a ? { escribir: 1, forChild: a.student.id, toTeacher: a.teacherUserId, about: a.title } : {};
  });

  readonly #colorKey = computed(() => {
    const color = this.#value()?.course.color;
    return isCourseColor(color) ? color : 'SLATE';
  });
  protected readonly heroColor = computed(() => courseColorVar(this.#colorKey()));
  protected readonly heroInk = computed(() => `var(--color-course-${this.#colorKey().toLowerCase()}-content)`);
  protected readonly iconName = computed<UiIconName>(() => {
    const icon = this.#value()?.course.icon;
    return icon && icon in UI_ICONS ? (icon as UiIconName) : (DEFAULT_SUBJECT_ICON as UiIconName);
  });

  /** BR-MOB-003.11: 404 for an assignment that isn't the child's; 403 for a child who isn't yours. */
  protected readonly errorText = computed(() => {
    const status = (this.detail.error() as { status?: number } | undefined)?.status;
    if (status === 404) return 'Tarea no encontrada.';
    if (status === 403) return 'No puedes ver la información de este estudiante.';
    return 'No se pudo cargar la tarea.';
  });
  protected readonly canRetry = computed(() => {
    const status = (this.detail.error() as { status?: number } | undefined)?.status;
    return status !== 404 && status !== 403;
  });

  protected short(iso: string): string {
    return shortDayText(iso);
  }
  /** The child's file, through a short-lived link (BR-MOB-003.11), in the phone's browser. */
  protected async openFile(): Promise<void> {
    if (this.opening()) return;
    this.opening.set(true);
    this.fileFailed.set(false);
    try {
      const file = await firstValueFrom(
        this.#http.get<ParentSubmissionFile>(
          `/api/v1/home/parent/child/${this.studentId()}/assignments/${this.assignmentId()}/submission-file`,
        ),
      );
      await openExternal(file.downloadUrl);
    } catch {
      this.fileFailed.set(true);
    } finally {
      this.opening.set(false);
    }
  }

  /** Links in the teacher's instructions open outside the app. */
  protected openLink(event: MouseEvent): void {
    const link = (event.target as HTMLElement | null)?.closest('[data-testid="assignment-details"] a');
    const href = link?.getAttribute('href');
    if (!href || !/^https?:\/\//i.test(href)) return;
    event.preventDefault();
    void openExternal(href);
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
