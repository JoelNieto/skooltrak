import {
  AppDatePipe,
  AppNumberPipe,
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
} from '#/ui';
import { NgClass } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { HttpClient, httpResource } from '@angular/common/http';
import { filter, switchMap } from 'rxjs';
import Auth from '../auth/auth';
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
      @if (gradeResource.hasValue()) {
        @let grade = gradeResource.value()!;
        <ui-breadcrumbs [items]="[{ label: 'Inicio', link: '/' }, { label: 'Calificaciones' }]" />
        <div uiCard class="mt-4">
          <div uiCardBody>
            <div class="flex justify-between items-center">
              <h1 class="text-xl font-semibold">{{ grade.title }}</h1>
              <div class="flex items-center gap-2" data-testid="grade-header">
                <ui-row-actions
                  [actions]="[{ id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' }]"
                  triggerText="Más acciones"
                  (action)="deleteGrade()"
                />
                @if (grade.published) {
                  <span uiBadge tone="success">
                    <ui-icon name="circle-check" />
                    Publicada</span
                  >
                } @else {
                  <button uiButton variant="primary" (click)="publishGrade()">
                    <ui-icon name="send" />
                    Publicar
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
                Las notas vienen de un quiz.
                <a class="link link-primary" [routerLink]="['/quizzes', grade.quizId]" [queryParams]="{ tab: 'results' }">
                  Ver el quiz
                </a>
              </p>
            }

            <lib-editor-viewer class="type-body" [innerHTML]="grade.comments" />
          </div>
        </div>
        <div uiCard class="mt-4">
          <div uiCardBody>
            <h3 uiCardTitle>Calificaciones</h3>
            <div class="overflow-x-auto w-full">
              <table uiTable class="w-full">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th class="text-center px-0 w-25">Calificacion</th>
                    <th class="px-2!">Comentarios</th>
                    <th>Actualizado</th>
                  </tr>
                </thead>
                <tbody>
                  @for (group of studentGradesByClassGroup(); track group.classGroup?.id ?? '__none__') {
                    <tr class="bg-surface-0/50">
                      <td colspan="4" class="font-semibold text-ink py-2">
                        @if (group.classGroup) {
                          {{ group.classGroup.name }}
                        } @else {
                          Sin grupo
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
        <lib-error
          (retry)="gradeResource.reload()"
          [description]="$safeNavigationMigration(gradeResource.error()?.message)"
        />
      }
      @if (gradeResource.isLoading()) {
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

  public metric = computed(() => this.gradeResource.value()?.course?.studyPlan?.gradeMetric);

  /** Groups student grades by class group, with "Sin grupo" last. */
  public studentGradesByClassGroup = computed(() => {
    const grade = this.gradeResource.value();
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
    this.#confirmation
      .confirm({
        title: 'Publicar calificacion',
        message:
          '¿Estás seguro de publicar esta calificacion? Esta calificacion se vera en el informe de calificaciones.',
      })
      .pipe(
        filter((result) => result),
        switchMap(() =>
          this.#http.patch('/api/v1/grades', {
            id: this.gradeResource.value()?.id ?? '',
            published: true,
          }),
        ),
      )
      .subscribe({
        next: () => {
          this.gradeResource.reload();
          this.#toast.showSuccess('Calificacion publicada correctamente');
        },
        error: (error) => {
          console.error(error);
          this.#toast.showError('Error al publicar la calificacion');
        },
      });
  }

  editGradeItem(studentGrade?: { id?: string; student?: unknown; score?: number | null; comments?: string | null }) {
    if (!studentGrade) return;
    this.#modal.open(StudentGradeForm, {
      data: {
        studentGrade,
        metric: this.metric(),
        // BR-ASM-001.8: changing a published score asks for a reason.
        published: !!this.gradeResource.value()?.published,
      },
      title: 'Editar calificacion',
    });
  }

  deleteGrade() {
    this.#confirmation
      .confirm({
        title: 'Eliminar calificacion',
        message: '¿Estás seguro de eliminar esta calificacion?',
      })
      .pipe(
        filter((result: boolean) => result === true),
        switchMap(() => this.#http.delete(`/api/v1/grades/${this.gradeResource.value()?.id ?? ''}`)),
      )
      .subscribe({
        next: () => {
          this.#router.navigate(['/courses', this.gradeResource.value()?.courseId]);
          this.#toast.showSuccess('Calificacion eliminada correctamente');
        },

        error: (error) => {
          console.error(error);
          this.#toast.showError('Error al eliminar la calificacion');
        },
      });
  }
}
