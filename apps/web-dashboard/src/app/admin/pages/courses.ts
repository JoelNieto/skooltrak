import {
  Button,
  Chip,
  ChipCount,
  Confirmation,
  Icon,
  Modal,
  Toast,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiNum,
  UiPaginator,
  UiRowAction,
  UiRowActions,
  UiSelect,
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
  tableQuery,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Degree, Prisma, StudyPlan } from '@generated/prisma';
import { filter, switchMap } from 'rxjs';
import { toFetchQueryParams, toFetchQueryRecord } from '../../core/fetch-query-params';
import { PaginatedResponse } from '../../core/pagination-meta';
import Store from '../../core/store';
import { SubjectCombobox } from '../../shared/subject-combobox';
import { NO_TEACHER, TeacherCombobox } from '../../shared/teacher-combobox';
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

/** The chip counts of `GET /api/v1/courses/facets` (ACA-002 FR .5–.7). */
interface CourseFacets {
  areas: { key: string; label: string; count: number }[];
  needs: { noTeacher: number; noStudents: number; noSchedule: number };
}

type CourseNeed = 'no-teacher' | 'no-students' | 'no-schedule';

@Component({
  selector: 'app-courses',
  imports: [
    Button,
    Chip,
    ChipCount,
    FormsModule,
    Icon,
    RouterLink,
    SubjectCombobox,
    TeacherCombobox,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiNum,
    UiPaginator,
    UiRowActions,
    UiSelect,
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
        <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
          <ui-field label="Grado">
            <select uiSelect [(ngModel)]="query.filters.degreeId">
              <option value="">Todos los grados</option>
              @for (degree of degrees.value(); track degree.id) {
                <option [value]="degree.id">{{ degree.name }}</option>
              }
            </select>
          </ui-field>
          <ui-field label="Plan de estudios">
            <select uiSelect [(ngModel)]="query.filters.studyPlanId">
              <option value="">Todos los planes</option>
              @for (studyPlan of planOptions(); track studyPlan.id) {
                <option [value]="studyPlan.id">{{ studyPlan.name }}</option>
              }
            </select>
          </ui-field>
          <ui-field label="Asignatura">
            <app-subject-combobox [(value)]="query.filters.subjectId" [creatable]="false" />
          </ui-field>
          <ui-field label="Docente">
            <app-teacher-combobox [(value)]="query.filters.teacherId" withNone />
          </ui-field>
        </ui-filter-menu>
        <ui-table-count [total]="total()" one="curso" other="cursos" />
        @if (query.activeFilters()) {
          <ng-container uiToolbarChips>
            @if (query.filters.degreeId()) {
              <ui-filter-chip [label]="'Grado: ' + selectedDegreeName()" (remove)="query.filters.degreeId.set('')" />
            }
            @if (query.filters.studyPlanId()) {
              <ui-filter-chip
                [label]="'Plan: ' + selectedStudyPlanName()"
                (remove)="query.filters.studyPlanId.set('')"
              />
            }
            @if (query.filters.subjectId()) {
              <ui-filter-chip
                [label]="'Asignatura: ' + selectedSubjectName()"
                (remove)="query.filters.subjectId.set('')"
              />
            }
            <!-- "Sin docente", the area and the needs show as the pressed quick chips below. -->
            @if (namedTeacherId()) {
              <ui-filter-chip [label]="teacherChipLabel()" (remove)="query.filters.teacherId.set('')" />
            }
            <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
          </ng-container>
        }
      </ui-table-toolbar>
      @if (areas().length || attention().length) {
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 pt-3 pb-3">
          @if (areas().length) {
            <div class="flex flex-wrap gap-2" role="group" aria-label="Filtrar por área">
              <button
                uiChip
                size="sm"
                [pressed]="!query.filters.area()"
                [attr.aria-label]="countLabel('Todas', totalAreaCount())"
                (click)="query.filters.area.set('')"
              >
                Todas
                <span uiChipCount aria-hidden="true">{{ totalAreaCount() }}</span>
              </button>
              @for (area of areas(); track area.key) {
                <button
                  uiChip
                  size="sm"
                  [pressed]="query.filters.area() === area.key"
                  [attr.aria-label]="countLabel(area.label, area.count)"
                  (click)="query.filters.area.set(area.key)"
                >
                  {{ area.label }}
                  <span uiChipCount aria-hidden="true">{{ area.count }}</span>
                </button>
              }
            </div>
          }
          @if (attention().length) {
            <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Necesitan atención">
              <span class="text-sm font-semibold text-ink-muted">Necesitan atención</span>
              @for (need of attention(); track need.key) {
                <button
                  uiChip
                  size="sm"
                  tone="warning"
                  [pressed]="need.pressed"
                  [attr.aria-label]="countLabel(need.label, need.count)"
                  (click)="toggleNeed(need.key)"
                >
                  {{ need.label }}
                  <span uiChipCount aria-hidden="true">{{ need.count }}</span>
                </button>
              }
            </div>
          }
        </div>
      }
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
  /** Names of the selected filters, for their chips. */
  protected readonly selectedStudyPlanName = computed(
    () => (this.studyPlans.value() ?? []).find((x) => x.id === this.query.filters.studyPlanId())?.name ?? '',
  );
  protected readonly selectedDegreeName = computed(
    () => (this.degrees.value() ?? []).find((x) => x.id === this.query.filters.degreeId())?.name ?? '',
  );
  protected readonly selectedSubjectName = computed(
    () => (this.subjects.value()?.data ?? []).find((x) => x.id === this.query.filters.subjectId())?.name ?? '',
  );
  /** The chosen teacher, unless it is "none" (that one shows as the "Sin docente" quick chip). */
  protected readonly namedTeacherId = computed(() => {
    const id = this.query.filters.teacherId();
    return id === NO_TEACHER ? '' : id;
  });
  protected readonly teacherChipLabel = computed(
    () => `Docente: ${(this.teachers.value()?.data ?? []).find((x) => x.id === this.namedTeacherId())?.name ?? ''}`,
  );
  protected readonly areas = computed(() => this.facetsList.rows()?.areas ?? []);
  protected readonly totalAreaCount = computed(() => this.areas().reduce((sum, area) => sum + area.count, 0));
  /**
   * The "Necesitan atención" chips with something to show (FR-ACA-002.6). "Sin docente" is the
   * teacher filter's "none" (BR .5), the other two the `needs` filter.
   */
  protected readonly attention = computed(() => {
    const needs = this.facetsList.rows()?.needs;
    if (!needs) return [];
    const { teacherId, needs: chosen } = this.query.filters;
    const chips: { key: CourseNeed; label: string; count: number; pressed: boolean }[] = [
      { key: 'no-teacher', label: 'Sin docente', count: needs.noTeacher, pressed: teacherId() === NO_TEACHER },
      { key: 'no-students', label: 'Sin estudiantes', count: needs.noStudents, pressed: chosen() === 'no-students' },
      { key: 'no-schedule', label: 'Sin horario', count: needs.noSchedule, pressed: chosen() === 'no-schedule' },
    ];
    return chips.filter((chip) => chip.count > 0 || chip.pressed);
  });
  /** The plans the "Plan de estudios" filter offers: those of the chosen grade (BR-ACA-002.4). */
  protected readonly planOptions = computed(() => {
    const degreeId = this.query.filters.degreeId();
    const plans = this.studyPlans.value() ?? [];
    return degreeId ? plans.filter((plan) => plan.degreeId === degreeId) : plans;
  });
  #modal = inject(Modal);
  #http = inject(HttpClient);
  #confirmation = inject(Confirmation);
  #store = inject(Store);
  #toast = inject(Toast);

  protected readonly query = tableQuery({
    sort: { active: 'name', direction: 'asc' },
    filters: { degreeId: '', studyPlanId: '', subjectId: '', teacherId: '', area: '', needs: '' },
    // FR-ACA-002.9: the view lives in the URL; sort keys are the table's uiSortHeader values.
    url: { sortKeys: ['name', 'shortName', 'code', 'subject', 'studyPlan', 'teacher', 'students'] },
  });

  public total = computed(() => this.coursesList.rows()?.meta.total ?? 0);

  public studyPlans = httpResource<StudyPlan[]>(
    () => {
      const schoolId = this.#store.currentSchoolId();
      if (!schoolId) {
        return undefined;
      }
      return {
        url: '/api/v1/study-plans/by-school',
        params: { schoolId },
      };
    },
    { defaultValue: [] },
  );

  public degrees = httpResource<Degree[]>(
    () => {
      const schoolId = this.#store.currentSchoolId();
      if (!schoolId) {
        return undefined;
      }
      return { url: '/api/v1/degrees/by-school', params: { schoolId } };
    },
    { defaultValue: [] },
  );

  /** Subjects and teachers by name, for the chips (the filter menu's comboboxes load their own options). */
  private readonly subjects = httpResource<PaginatedResponse<{ id: string; name: string }>>(() => ({
    url: '/api/v1/subjects',
    params: toFetchQueryParams({ pageSize: 100, orderBy: 'name' }),
  }));
  private readonly teachers = httpResource<PaginatedResponse<{ id: string; name: string }>>(() => ({
    url: '/api/v1/teachers',
    params: toFetchQueryParams({ pageSize: 100, orderBy: 'name', orderDirection: 'asc' }),
  }));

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

  /** Counts for the chips: same search and filters as the list, so they follow it (FR-ACA-002.7). */
  private readonly facets = httpResource<CourseFacets>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) {
      return undefined;
    }
    const { search } = this.query.params();
    return {
      url: '/api/v1/courses/facets',
      params: toFetchQueryRecord({ search, schoolId, ...this.query.filterValues() }),
    };
  });
  /** The previous counts stay while the next ones load, so the chips don't blink. */
  private readonly facetsList = listState(this.facets);

  constructor() {
    // BR-ACA-002.4: changing the grade clears a plan that is not one of its plans.
    effect(() => {
      const plans = this.studyPlans.value() ?? [];
      const planId = this.query.filters.studyPlanId();
      if (this.query.filters.degreeId() && planId && plans.length && !this.planOptions().some((p) => p.id === planId)) {
        this.query.filters.studyPlanId.set('');
      }
    });
  }

  /** "Exactas, 3 cursos": the chip's name for assistive tech, whose count is aria-hidden. */
  protected countLabel(label: string, count: number): string {
    return `${label}, ${count} ${count === 1 ? 'curso' : 'cursos'}`;
  }

  /** Sets or clears a "Necesitan atención" chip; "Sin docente" is the teacher filter's "none" (BR .5). */
  protected toggleNeed(need: CourseNeed): void {
    const { teacherId, needs } = this.query.filters;
    if (need === 'no-teacher') {
      teacherId.set(teacherId() === NO_TEACHER ? '' : NO_TEACHER);
    } else {
      needs.set(needs() === need ? '' : need);
    }
  }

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
        this.facets.reload();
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
          this.facets.reload();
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
