import {
  AppDatePipe,
  AppNumberPipe,
  Alert,
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  CardTitle,
  Confirmation,
  EditorViewer,
  Error,
  Icon,
  Loader,
  Modal,
  Toast,
  UiTable,
  UiRowActions,
  UiRowAction,
} from '#/ui';
import { NgClass } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { filter, switchMap } from 'rxjs';
import { isRefusal } from '../communication/action-error';
import { lastLoaded } from '../communication/last-loaded';
import Auth from '../auth/auth';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { GRADEBOOK_TEXTS } from '../gradebook/i18n/gradebook.texts';
import { refusalText } from '../gradebook/refusal-text';
import StudentGradeForm from './student-grade-form';

type GradeDetail = {
  id: string;
  title: string;
  published?: boolean;
  comments?: string;
  courseId?: string;
  /** The quiz the column takes its scores from (ACA-004 BR .16). */
  quizId?: string | null;
  bucket?: { name?: string | null } | null;
  course?: {
    id?: string;
    name?: string;
    studyPlan?: {
      gradeMetric?: { minimumApproval?: number; minimumExcellence?: number } | null;
    } | null;
  } | null;
  studentGrades?: Array<{
    id: string;
    score?: number | null;
    /** ASM-001 BR .3 */
    excused?: boolean;
    comments?: string | null;
    updatedAt?: string;
    student?: { firstName?: string; fatherName?: string; classGroup?: { id?: string; name?: string } | null };
  }>;
};

@Component({
  selector: 'app-grade',
  imports: [
    AppDatePipe,
    AppNumberPipe,
    Alert,
    UiRowActions,
    Breadcrumbs,
    UiTable,
    Badge,
    Card,
    CardBody,
    CardTitle,
    Button,
    Loader,
    RouterLink,
    EditorViewer,
    Error,
    NgClass,
    Icon,
  ],
  template: `
    @defer {
      @if (loadedGrade()) {
        @let grade = loadedGrade()!;
        <ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('grade.breadcrumb') }]" />
        @if (gradeResource.error()) {
          <div uiAlert tone="danger" class="mt-4" data-testid="reload-failed">
            <ui-icon name="circle-alert" />
            <span class="min-w-0 flex-1">
              <strong class="block">{{ errorTitle() }}</strong>
              {{ errorText() }}
            </span>
            <button uiButton size="sm" type="button" (click)="gradeResource.reload()">{{ t('retry') }}</button>
          </div>
        }
        <div uiCard class="mt-4">
          <div uiCardBody>
            <div class="flex flex-wrap justify-between items-center gap-2">
              <h1 class="text-xl font-semibold">{{ grade.title }}</h1>
              <div class="flex items-center gap-2" data-testid="grade-header">
                @if (actions().length) {
                  <ui-row-actions
                    [actions]="actions()"
                    [triggerText]="t('grade.moreActions')"
                    (action)="$event === 'unpublish' ? unpublishGrade() : deleteGrade()"
                  />
                }
                @if (grade.published) {
                  <span uiBadge tone="success">
                    <ui-icon name="circle-check" />
                    {{ t('published') }}</span
                  >
                } @else {
                  <button uiButton variant="primary" [loading]="busy()" (click)="publishGrade()">
                    <ui-icon name="send" />
                    {{ t('grade.publish') }}
                  </button>
                }
              </div>
            </div>
            <div class="flex items-center gap-2">
              <a class="link link-primary" [routerLink]="['/courses', $safeNavigationMigration(grade.course?.id)]">
                {{ grade.course?.name }} </a
              >/
              {{ grade.bucket?.name }}
            </div>
            @if (grade.quizId && auth.hasPermission('MANAGE_QUIZZES')) {
              <p class="text-sm text-ink-muted" data-testid="grade-from-quiz">
                {{ t('grade.fromQuiz') }}
                <a class="link link-primary" [routerLink]="['/quizzes', grade.quizId]" [queryParams]="{ tab: 'results' }">
                  {{ t('grade.seeQuiz') }}
                </a>
              </p>
            }

            <lib-editor-viewer class="type-body" [innerHTML]="grade.comments" />
          </div>
        </div>
        <div uiCard class="mt-4">
          <div uiCardBody>
            <h3 uiCardTitle>{{ t('grade.scores') }}</h3>
            <div class="overflow-x-auto w-full">
              <table uiTable class="w-full">
                <thead>
                  <tr>
                    <th>{{ t('grade.name') }}</th>
                    <th class="text-center px-0 w-25">{{ t('grade.score') }}</th>
                    <th class="px-2!">{{ t('comments') }}</th>
                    <th>{{ t('grade.updated') }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (group of studentGradesByClassGroup(); track group.classGroup?.id ?? '__none__') {
                    <tr class="bg-surface-0/50">
                      <td colspan="4" class="font-semibold text-ink py-2">
                        @if (group.classGroup) {
                          {{ group.classGroup.name }}
                        } @else {
                          {{ t('noGroup') }}
                        }
                      </td>
                    </tr>
                    @for (studentGrade of group.studentGrades; track studentGrade.id) {
                      <tr>
                        <td class="overflow-hidden">
                          <span class="block truncate">
                            {{ studentGrade.student?.firstName }}
                            {{ studentGrade.student?.fatherName }}
                          </span>
                        </td>
                        <td
                          class="font-semibold text-center px-0! cursor-pointer hover:bg-surface-2"
                          (click)="editGradeItem(studentGrade)"
                          [ngClass]="{
                            'text-success! bg-success/10':
                              studentGrade.score !== null &&
                              studentGrade.score !== undefined &&
                              metric() &&
                              studentGrade.score >= (metric()?.minimumApproval ?? 0),
                            'text-warning! bg-warning/10':
                              studentGrade.score !== null &&
                              studentGrade.score !== undefined &&
                              metric() &&
                              studentGrade.score >= (metric()?.minimumApproval ?? 0) &&
                              studentGrade.score < (metric()?.minimumExcellence ?? 0),
                            'text-error! bg-error/10':
                              studentGrade.score !== null &&
                              studentGrade.score !== undefined &&
                              metric() &&
                              studentGrade.score < (metric()?.minimumApproval ?? 0),
                          }"
                        >
                          @if (studentGrade.excused) {
                            EX
                          } @else if (studentGrade.score !== null && studentGrade.score !== undefined) {
                            {{ studentGrade.score | appNumber: 1 : 1 }}
                          } @else {
                            <ui-icon name="ellipsis" class="text-2xl" />
                          }
                        </td>
                        <td class="overflow-hidden text-ellipsis whitespace-nowrap max-w-50 pl-2!">
                          {{ studentGrade.comments }}
                        </td>
                        <td>{{ studentGrade.updatedAt | appDate: 'dateTime' }}</td>
                      </tr>
                    }
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      } @else if (gradeResource.error()) {
        <lib-error (retry)="gradeResource.reload()" [title]="errorTitle()" [description]="errorText()" />
      }
      @if (gradeResource.isLoading() && !loadedGrade()) {
        <lib-loader />
      }
    } @loading (after 100ms; minimum 1s) {
      <lib-loader />
    } @placeholder (minimum 1s) {
      <lib-loader />
    }
  `,
})
export default class Grade {
  public id = input.required<string>();
  #http = inject(HttpClient);
  #router = inject(Router);
  #modal = inject(Modal);
  #confirmation = inject(Confirmation);
  #toast = inject(Toast);
  protected readonly auth = inject(Auth);
  public gradeResource = httpResource<GradeDetail>(() => `/api/v1/grades/${this.id()}/with-course`);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(GRADEBOOK_TEXTS);
  /** A publication, its undoing or a deletion on its way: asked once. */
  protected readonly busy = signal(false);

  /** Stays while the grade is asked for again, and if that fails. */
  protected readonly loadedGrade = lastLoaded(() => this.id(), this.gradeResource);

  protected readonly errorTitle = computed(() => {
    const error = this.gradeResource.error();
    if (!isRefusal(error)) return this.t('grade.loadFailed');
    return (error as HttpErrorResponse).status === 403 ? this.t('grade.noAccess') : this.t('grade.notFound');
  });
  protected readonly errorText = loadErrorText(
    () => (isRefusal(this.gradeResource.error()) ? this.gradeResource.error() : undefined),
    this.i18n.language,
    () => this.t('checkConnection'),
  );

  public metric = computed(() => this.loadedGrade()?.course?.studyPlan?.gradeMetric);

  /** A published grade isn't deleted: an admin unpublishes it first (ASM-001 BR .9). */
  protected readonly actions = computed<UiRowAction[]>(() => {
    if (!this.loadedGrade()?.published) {
      return [{ id: 'delete', label: this.t('grade.delete'), icon: 'trash-2', tone: 'danger' }];
    }
    // The roles the API takes as admins; `Auth.isAdmin` leaves SYSADMIN out.
    const admin = this.auth.isAdmin() || this.auth.role() === 'SYSADMIN';
    return admin ? [{ id: 'unpublish', label: this.t('grade.unpublish'), icon: 'eye-off' }] : [];
  });

  /** Groups student grades by class group, with "Sin grupo" last. */
  public studentGradesByClassGroup = computed(() => {
    const grade = this.loadedGrade();
    if (!grade?.studentGrades?.length) return [];
    const studentGrades = grade.studentGrades;
    type StudentGrade = (typeof studentGrades)[number];
    const groups = new Map<
      string | null,
      { classGroup: { id: string; name: string } | null; studentGrades: StudentGrade[] }
    >();
    for (const sg of studentGrades) {
      const rawCg = sg.student?.classGroup;
      const cg: { id: string; name: string } | null =
        rawCg?.id && rawCg?.name ? { id: rawCg.id, name: rawCg.name } : null;
      const key = cg?.id ?? '__none__';
      const group = groups.get(key);
      if (group) {
        group.studentGrades.push(sg as StudentGrade);
      } else {
        groups.set(key, { classGroup: cg, studentGrades: [sg as StudentGrade] });
      }
    }
    const result = [...groups.values()];
    result.sort((a, b) => {
      if (!a.classGroup) return 1;
      if (!b.classGroup) return -1;
      return a.classGroup.name.localeCompare(b.classGroup.name);
    });
    return result;
  });

  publishGrade() {
    if (this.busy()) return;
    this.#confirmation
      .confirm({
        title: this.t('grade.publishTitle'),
        message: this.t('grade.publishConfirm'),
      })
      .pipe(
        filter((result) => result),
        switchMap(() => {
          this.busy.set(true);
          return this.#http.patch('/api/v1/grades', {
            id: this.loadedGrade()?.id ?? '',
            published: true,
          });
        }),
      )
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.gradeResource.reload();
          this.#toast.showSuccess(this.t('grade.publishedToast'));
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.#toast.showError(refusalText(error, this.t('grade.publishFailed')));
        },
      });
  }

  unpublishGrade() {
    if (this.busy()) return;
    this.#confirmation
      .confirm({
        title: this.t('grade.unpublishTitle'),
        message: this.t('grade.unpublishConfirm'),
      })
      .pipe(
        filter((result) => result),
        switchMap(() => {
          this.busy.set(true);
          return this.#http.patch('/api/v1/grades', {
            id: this.loadedGrade()?.id ?? '',
            published: false,
          });
        }),
      )
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.gradeResource.reload();
          this.#toast.showSuccess(this.t('grade.unpublishedToast'));
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.#toast.showError(refusalText(error, this.t('grade.unpublishFailed')));
        },
      });
  }

  editGradeItem(studentGrade?: { id?: string; student?: unknown; score?: number | null; comments?: string | null }) {
    if (!studentGrade) return;
    this.#modal
      .open(StudentGradeForm, {
        data: {
          studentGrade,
          metric: this.metric(),
          // BR-ASM-001.8: changing a published score asks for a reason.
          published: !!this.loadedGrade()?.published,
        },
        title: () => this.t('grade.editTitle'),
      })
      .closed.subscribe((saved) => {
        if (saved) this.gradeResource.reload();
      });
  }

  deleteGrade() {
    if (this.busy()) return;
    this.#confirmation
      .confirm({
        title: this.t('grade.deleteTitle'),
        message: this.t('grade.deleteConfirm'),
      })
      .pipe(
        filter((result: boolean) => result === true),
        switchMap(() => {
          this.busy.set(true);
          return this.#http.delete(`/api/v1/grades/${this.loadedGrade()?.id ?? ''}`);
        }),
      )
      .subscribe({
        next: () => {
          this.#router.navigate(['/courses', this.loadedGrade()?.courseId]);
          this.#toast.showSuccess(this.t('grade.deletedToast'));
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.#toast.showError(refusalText(error, this.t('grade.deleteFailed')));
          // Published meanwhile, for one: show it as it is now.
          if ((error as HttpErrorResponse).status === 409) this.gradeResource.reload();
        },
      });
  }
}
