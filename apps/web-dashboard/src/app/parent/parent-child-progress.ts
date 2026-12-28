import { Card, CardBody, PageHeader, Spinner, StatCard, UiTable, Formats } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { courseAverage } from '@/shared';
import { Router } from '@angular/router';
import { ParentContext } from './parent-context.service';
import { oneDecimal } from '../core/formatting';

interface GradeRow {
  id: string;
  subject: string;
  /** Null without a scored grade; written when shown, so it follows the language. */
  score: number | null;
  note: string;
}

@Component({
  selector: 'app-parent-child-progress',
  imports: [Spinner, UiTable, Card, CardBody, PageHeader, StatCard],
  template: `
    <lib-page-header
      title="Progreso del estudiante"
      [subtitle]="child() ? child()!.name + ' · ' + child()!.schoolName : 'Detalle de calificaciones'"
      actionLabel="Volver"
      actionIcon="arrow-left"
      (action)="back()"
    />

    @if (!child()) {
      <div uiCard class="mt-6">
        <div uiCardBody class="text-ink-muted">Selecciona un hijo desde el portal para ver su progreso.</div>
      </div>
    } @else {
      <div class="grid gap-4 md:grid-cols-3">
        <lib-stat-card label="Promedio" [value]="score(average())" helper="Último corte" />
        <lib-stat-card label="Materias" [value]="rows().length.toString()" helper="Cursos activos" />
        <lib-stat-card label="Escuela" [value]="child()!.schoolName" helper="Contexto del hijo" />
      </div>

      <div uiCard class="mt-6">
        <div uiCardBody>
          <h2 class="text-lg font-semibold text-ink-strong">Calificaciones por materia</h2>
          @if (loading()) {
            <div class="flex justify-center py-8">
              <span uiSpinner></span>
            </div>
          } @else {
            <div class="overflow-x-auto">
              <table uiTable>
                <thead>
                  <tr>
                    <th>Materia</th>
                    <th>Nota</th>
                    <th>Comentario</th>
                  </tr>
                </thead>
                <tbody>
                  @for (item of rows(); track item.id) {
                    <tr>
                      <td>{{ item.subject }}</td>
                      <td>{{ score(item.score) }}</td>
                      <td class="text-sm text-ink-muted">{{ item.note }}</td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="3" class="text-ink-muted">Sin calificaciones publicadas.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      </div>
    }
  `,
})
export default class ParentChildProgress implements OnInit {
  protected readonly formats = inject(Formats);
  private http = inject(HttpClient);
  private router = inject(Router);
  private ctx = inject(ParentContext);

  public child = this.ctx.selectedChild;
  public loading = signal(true);
  public rows = signal<GradeRow[]>([]);
  public average = signal<number | null>(null);

  protected score(value: number | null): string {
    return value === null ? '—' : oneDecimal(this.formats.current(), value);
  }

  ngOnInit() {
    const selected = this.ctx.selectedChild();
    if (!selected) {
      this.loading.set(false);
      return;
    }
    this.http.get<any[]>(`/api/v1/students/${selected.studentId}/grades`).subscribe({
      next: (courses) => {
        const rows: GradeRow[] = [];
        let total = 0;
        let count = 0;
        for (const course of courses ?? []) {
          const subject = course?.subject?.name ?? course?.name ?? 'Materia';
          const studentGrades = (course?.grades ?? [])
            .flatMap((g: any) => g?.studentGrades ?? [])
            .filter((sg: any) => sg?.studentId === selected.studentId);
          // The product's one average (ASM-001 BR .4): each bucket's mean, weighted by bucket weight.
          const avg = courseAverage(
            (course?.grades ?? []).flatMap((g: any) =>
              (g?.studentGrades ?? [])
                .filter((sg: any) => sg?.studentId === selected.studentId)
                .map((sg: any) => ({ bucketId: g.bucketId, weight: Number(g.bucket?.weight ?? 0), score: parseFloat(sg?.score) })),
            ),
          );
          if (avg !== null) {
            total += avg;
            count += 1;
            const note = studentGrades.find((sg: any) => sg?.comment)?.comment ?? '';
            rows.push({
              id: course.id,
              subject,
              score: avg,
              note,
            });
          } else {
            rows.push({ id: course.id, subject, score: null, note: '' });
          }
        }
        this.rows.set(rows);
        this.average.set(count > 0 ? total / count : null);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  back() {
    this.router.navigate(['/parent/portal']);
  }
}
