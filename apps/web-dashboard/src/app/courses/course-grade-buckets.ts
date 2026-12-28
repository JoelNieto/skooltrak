import { Button, Modal, UiTable, Formats } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, inject, input } from '@angular/core';
import GradeBucketForm from './grade-buckets-form';
@Component({
  selector: 'app-course-grade-buckets',
  imports: [UiTable, Button],
  template: `
    <div class="flex justify-end">
      <button uiButton variant="primary" (click)="editBucket()">Agregar ponderacion</button>
    </div>
    <div class="overflow-x-auto">
      <table uiTable>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Ponderacion</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          @for (bucket of bucketsResource.value(); track bucket.id) {
            <tr>
              <td>{{ bucket.name }}</td>
              <td>{{ weight(bucket.weight) }}</td>
              <td>
                <button uiButton size="sm" (click)="editBucket(bucket)">Editar</button>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export default class CourseGradeBuckets {
  protected readonly formats = inject(Formats);

  protected weight(value: number | string): string {
    return this.formats.current().percent(Number(value) / 100, { maxFractionDigits: 2 });
  }
  public courseId = input.required<string>();
  #modal = inject(Modal);

  public bucketsResource = httpResource<any[]>(() => {
    const courseId = this.courseId();
    if (!courseId) {
      return undefined;
    }
    return `/api/v1/grade-buckets/by-course/${courseId}`;
  });

  editBucket(bucket?: { id: string; name: string; weight: number; courseId?: string }) {
    this.#modal
      .open(GradeBucketForm, {
        data: {
          courseId: this.courseId(),
          bucket,
        },
        size: 'small',
      })
      .closed.subscribe((res) => {
        if (res) {
          this.bucketsResource.reload();
        }
      });
  }
}
