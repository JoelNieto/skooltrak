import { Alert, Button, Modal, UiTable, Formats } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import GradeBucketForm from './grade-buckets-form';
import { COURSE_TEXTS } from './i18n/course.texts';

@Component({
  selector: 'app-course-grade-buckets',
  imports: [Alert, UiTable, Button],
  template: `
    <div class="flex justify-end">
      <button uiButton variant="primary" (click)="editBucket()">{{ t('weighting.add') }}</button>
    </div>
    @if (bucketsResource.error()) {
      <div uiAlert tone="danger" role="alert" class="my-3">
        <span class="flex-1">{{ t('weighting.loadFailed') }}</span>
        <button uiButton variant="ghost" size="sm" type="button" (click)="bucketsResource.reload()">{{ t('retry') }}</button>
      </div>
    }
    <div class="overflow-x-auto">
      <table uiTable>
        <thead>
          <tr>
            <th>{{ t('weighting.name') }}</th>
            <th>{{ t('weighting.weight') }}</th>
            <th>{{ t('weighting.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          @for (bucket of buckets(); track bucket.id) {
            <tr>
              <td>{{ bucket.name }}</td>
              <td>{{ weight(bucket.weight) }}</td>
              <td>
                <button uiButton size="sm" (click)="editBucket(bucket)">{{ t('weighting.edit') }}</button>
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
  protected readonly t = inject(I18n).area(COURSE_TEXTS);
  protected readonly buckets = computed(() => loaded(this.bucketsResource));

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
