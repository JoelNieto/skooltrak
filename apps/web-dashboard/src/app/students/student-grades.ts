import { Badge, BadgeTone, Card, EmptyState, UiTable } from '#/ui';
import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { StudentProfile } from './student-layout';

/** One scored grade of the profile's `studentGrades`. */
interface StudentGradeRow {
  id: string;
  score: number | null;
  excused?: boolean;
  comments?: string | null;
  grade?: { title?: string; date?: string; course?: { id: string }; bucket?: { name?: string } | null } | null;
}

/** A course's grade table: Académico, Mis notas and Mi curso (PPL-002 FR .4). The server sends only the courses the caller may see. */
@Component({
  selector: 'app-student-grades',
  imports: [Badge, Card, DatePipe, DecimalPipe, EmptyState, UiTable],
  template: `
    <div class="flex flex-col gap-4">
      @for (course of student().courses ?? []; track course.id) {
        <section uiCard [attr.aria-label]="course.subject?.name">
          <div class="flex flex-col border-b border-line p-4">
            <h3 class="font-semibold">{{ course.subject?.name }}</h3>
            <p class="text-sm text-ink-muted">{{ teacherName(course) }}</p>
          </div>
          <div class="overflow-x-auto">
            <table uiTable density="compact" zebra>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Tipo</th>
                  <th>Fecha</th>
                  <th>Comentarios</th>
                  <th>Calificación</th>
                </tr>
              </thead>
              <tbody>
                @for (grade of gradesOf(course.id); track grade.id) {
                  <tr>
                    <td>{{ grade.grade?.title }}</td>
                    <td>{{ grade.grade?.bucket?.name }}</td>
                    <td>{{ grade.grade?.date | date: 'dd/MM/yyyy' }}</td>
                    <td>{{ grade.comments }}</td>
                    <td>
                      @if (grade.excused) {
                        <span uiBadge size="sm">Exenta</span>
                      } @else {
                        <span uiBadge size="sm" [tone]="tone(grade)">{{ grade.score | number: '1.1-1' }}</span>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="text-ink-subtle">Sin calificaciones todavía.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @empty {
        <lib-empty-state title="Sin cursos" description="El estudiante no tiene cursos matriculados." icon="book-open" />
      }
    </div>
  `,
})
export class StudentGrades {
  readonly student = input.required<StudentProfile>();
  /** The study plan's scale, to colour each score. */
  readonly metric = input<{ minimumExcellence?: number; minimumApproval?: number } | null>(null);

  protected gradesOf(courseId: string): StudentGradeRow[] {
    return ((this.student().studentGrades ?? []) as StudentGradeRow[]).filter((g) => g.grade?.course?.id === courseId);
  }

  protected teacherName(course: { teacher?: { firstName?: string; fatherName?: string } | null }): string {
    const teacher = course.teacher;
    return teacher ? [teacher.firstName, teacher.fatherName].filter(Boolean).join(' ') : 'Sin profesor';
  }

  protected tone(grade: { score?: number | null }): BadgeTone {
    const metric = this.metric();
    if (!metric || grade.score == null || metric.minimumExcellence == null || metric.minimumApproval == null) return 'neutral';
    if (grade.score >= metric.minimumExcellence) return 'success';
    if (grade.score >= metric.minimumApproval) return 'warning';
    return 'danger';
  }
}
