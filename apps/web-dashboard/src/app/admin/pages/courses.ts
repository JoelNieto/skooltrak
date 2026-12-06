import {
  Button,
  Confirmation,
  Icon,
  Modal,
  Toast,
  UiNum,
  UiPaginator,
  UiRowAction,
  UiRowActions,
  UiSortHeader,
  UiTable,
  UiTableCount,
  UiTableEmpty,
  UiTableError,
  UiTableNoResults,
  UiTablePanel,
  UiTableSearch,
  UiTableSkeleton,
  UiTableToolbar,
  listState,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Prisma } from '@generated/prisma';
import { filter, switchMap } from 'rxjs';
import { toFetchQueryRecord } from '../../core/fetch-query-params';
import { PaginatedResponse } from '../../core/pagination-meta';
import Store from '../../core/store';
import { CourseFilterChips, CourseFilterMenu, CourseFilterState, CourseQuickChips } from '../../courses/course-filters';
import CoursesForm from '../forms/courses-form';

type Teacher = Prisma.TeacherGetPayload<{ include: { user: true } }> & {
  name: string;
  initials: string;
};

type CourseType = Prisma.CourseGetPayload<{
  include: { subject: true; studyPlan: true };
}> & {
  teacher: Teacher;
  /** Active enrollments (ACA-002 BR .8). */
  studentCount: number;
};

@Component({
  selector: 'app-courses',
  imports: [
    Button,
    CourseFilterChips,
    CourseFilterMenu,
    CourseQuickChips,
    Icon,
    RouterLink,
    UiNum,
    UiPaginator,
    UiRowActions,
    UiSortHeader,
    UiTable,
    UiTableCount,
    UiTableEmpty,
    UiTableError,
    UiTableNoResults,
    UiTablePanel,
    UiTableSearch,
    UiTableSkeleton,
    UiTableToolbar,
  ],
  template: `
    <div class="mb-4 flex justify-end">
      <button uiButton variant="primary" type="button" (click)="editCourse()">
        <ui-icon name="circle-plus" class="text-base" /> Nuevo curso
      </button>
    </div>
    <ui-table-panel>
      <ui-table-toolbar label="Filtrar cursos">
        <ui-table-search [query]="query" placeholder="Buscar por nombre o código" />
        <app-course-filter-menu [state]="filters" />
        <ui-table-count [total]="total()" one="curso" other="cursos" />
        @if (query.activeFilters()) {
          <app-course-filter-chips uiToolbarChips [state]="filters" />
        }
      </ui-table-toolbar>
      <app-course-quick-chips [state]="filters" />
      <table uiTable [(sort)]="query.sort" [attr.aria-busy]="courses.isLoading()">
        <thead>
          <tr>
            <th uiSortHeader="name">Nombre</th>
            <th uiSortHeader="shortName">Nombre corto</th>
            <th uiSortHeader="code">Código</th>
            <th uiSortHeader="subject">Asignatura</th>
            <th uiSortHeader="studyPlan">Plan de estudio</th>
            <th uiSortHeader="teacher">Docente</th>
            <th uiSortHeader="students" uiNum>Estudiantes</th>
            <th class="w-12"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        @switch (coursesList.phase()) {
          @case ('skeleton') {
            <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="8"></tbody>
          }
          @case ('error') {
            <tbody>
              <tr uiTableError [columns]="8" (retry)="courses.reload()"></tr>
            </tbody>
          }
          @case ('ready') {
            <tbody>
              @for (course of coursesList.rows()?.data; track course.id) {
                <tr>
                  <td>
                    {{ course.name }}
                  </td>
                  <td>{{ course.shortName }}</td>
                  <td>{{ course.code }}</td>
                  <td>{{ course.subject.name }}</td>
                  <td>{{ course.studyPlan.name }}</td>
                  <td>
                    @if (course.teacher) {
                      <a [routerLink]="['/teachers', course.teacher.id]" class="link link-primary">
                        {{ course.teacher.firstName }} {{ course.teacher.fatherName }}
                      </a>
                    } @else {
                      --
                    }
                  </td>
                  <td uiNum>{{ course.studentCount }}</td>
                  <td>
                    <ui-row-actions
                      [actions]="rowActions(course)"
                      [label]="'Acciones para ' + course.name"
                      (action)="onRowAction($event, course)"
                    />
                  </td>
                </tr>
              } @empty {
                @if (query.filtered()) {
                  <tr uiTableNoResults [columns]="8" (clear)="query.clear()"></tr>
                } @else {
                  <tr uiTableEmpty [columns]="8" icon="book-open" title="Aún no hay cursos"></tr>
                }
              }
            </tbody>
          }
        }
      </table>
      <ui-paginator [query]="query" [total]="total()" />
    </ui-table-panel>
  `,
})
export default class Courses {
  #modal = inject(Modal);
  #http = inject(HttpClient);
  #confirmation = inject(Confirmation);
  #store = inject(Store);
  #toast = inject(Toast);

  /** The filters, the chips and their counts: shared with the staff list on /courses. */
  protected readonly filters = new CourseFilterState({
    full: true,
    // The table's uiSortHeader values.
    sortKeys: ['name', 'shortName', 'code', 'subject', 'studyPlan', 'teacher', 'students'],
  });
  protected readonly query = this.filters.query;

  public total = computed(() => this.coursesList.rows()?.meta.total ?? 0);

  public courses = httpResource<PaginatedResponse<CourseType>>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) {
      return undefined;
    }
    return {
      url: '/api/v1/courses',
      params: toFetchQueryRecord({
        ...this.query.params(),
        schoolId,
        ...this.query.filterValues(),
      }),
    };
  });

  /** courses with smooth loading: previous rows stay while the next page / sort / search loads. */
  protected readonly coursesList = listState(this.courses);

  public editCourse(
    course?: Prisma.CourseGetPayload<{
      include: { subject: true; studyPlan: true };
    }>,
  ) {
    this.#modal
      .open(CoursesForm, {
        title: course ? 'Editar Curso' : 'Agregar Curso',
        data: {
          course,
        },
      })
      .closed.subscribe(() => {
        this.courses.reload();
        this.filters.facets.reload();
      });
  }

  public deleteCourse(course: Prisma.CourseGetPayload<false>) {
    this.#confirmation
      .confirm({
        title: 'Eliminar Curso',
        message: `¿Estás seguro de eliminar el curso ${course.name}?`,
      })
      .pipe(
        filter((confirmed: boolean) => confirmed === true),
        switchMap(() => this.#http.delete(`/api/v1/courses/${course.id}`)),
      )
      .subscribe({
        next: () => {
          this.courses.reload();
          this.filters.facets.reload();
          this.#toast.showSuccess('Curso eliminado correctamente');
        },
        error: (error) => {
          console.error(error);
          this.#toast.showError('Error al eliminar el curso');
        },
      });
  }

  /** The actions in each row's menu (ui-row-actions). */
  protected rowActions(course: CourseType): UiRowAction[] {
    return [
      { id: 'view', label: 'Ver', icon: 'eye', link: ['/courses', course.id] },
      { id: 'edit', label: 'Editar', icon: 'pencil' },
      { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
    ];
  }

  protected onRowAction(action: string, course: CourseType): void {
    switch (action) {
      case 'edit':
        this.editCourse(course);
        break;
      case 'delete':
        this.deleteCourse(course);
        break;
    }
  }
}
