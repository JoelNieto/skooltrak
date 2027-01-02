import { Alert, Badge, Button, ModalFooter, Toast, UiField, UiInput, UiSelect } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder } from '@angular/forms';
import { form, FormField, required } from '@angular/forms/signals';
import { forkJoin } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import Store from '../core/store';
import { refusalText } from '../gradebook/refusal-text';
import { FILES_TEXTS } from './i18n/files.texts';

type ShareTargets = {
  COURSE: { ids: string[]; labels: Record<string, string> };
  CLASS_GROUP: { ids: string[]; labels: Record<string, string> };
  SCHOOL: { ids: string[]; labels: Record<string, string> };
  USER: { ids: string[]; labels: Record<string, string> };
};

interface FileShareFormData {
  targetType: 'COURSE' | 'CLASS_GROUP' | 'SCHOOL' | 'USER';
  targetId: string;
  courseId: string;
  permission: 'VIEW' | 'EDIT';
}

@Component({
  selector: 'app-file-share-form',
  imports: [Alert, Badge, UiField, UiInput, UiSelect, Button, FormField, ModalFooter],
  template: `<form (submit)="onSubmit($event)">
    <div class="flex flex-col gap-4">
      <ui-field [label]="t('shareForm.with')" [field]="form.targetType">
        <select uiSelect id="targetType" [formField]="form.targetType">
          <option value="COURSE">{{ t('shareForm.targets.COURSE') }}</option>
          <option value="CLASS_GROUP">{{ t('shareForm.targets.CLASS_GROUP') }}</option>
          <option value="SCHOOL">{{ t('shareForm.targets.SCHOOL') }}</option>
          <option value="USER">{{ t('shareForm.targets.USER') }}</option>
        </select>
      </ui-field>
      <ui-field [label]="t('shareForm.ids')">
        @if (form.targetType().value() === 'COURSE') {
          <div class="flex flex-col sm:flex-row gap-2">
            <select uiSelect id="courseId" [formField]="form.courseId" class="sm:flex-1">
              <option value="" disabled selected>{{ t('shareForm.chooseCourse') }}</option>
              @for (course of courses(); track course.id) {
                <option [value]="course.id">{{ course.name }}</option>
              }
            </select>
            <button uiButton class="w-full sm:w-auto" type="button" (click)="addTarget()">{{ t('shareForm.add') }}</button>
          </div>
        } @else {
          <div class="flex flex-col sm:flex-row gap-2">
            <input
              uiInput
              id="targetId"
              type="text"
              class="sm:flex-1"
              [formField]="form.targetId"
              [placeholder]="t('shareForm.idPlaceholder')"
            />
            <button uiButton class="w-full sm:w-auto" type="button" (click)="addTarget()">{{ t('shareForm.add') }}</button>
          </div>
        }
        @if (form.targetType().value() === 'COURSE' && coursesResource.error()) {
          <div uiAlert tone="danger" role="alert" class="mt-2">
            <span>{{ t('shareForm.coursesFailed') }}</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="coursesResource.reload()">
              {{ t('retry') }}
            </button>
          </div>
        }
        @if (targetIds().length > 0) {
          <div class="mt-2 flex flex-wrap gap-2">
            @for (id of targetIds(); track id) {
              <span uiBadge class="gap-2">
                {{ targetLabel(id) }}
                <button
                  type="button"
                  class="text-xs"
                  [attr.aria-label]="t('shareForm.remove', { name: targetLabel(id) })"
                  (click)="removeTarget(id)"
                >
                  ✕
                </button>
              </span>
            }
          </div>
        }
      </ui-field>
      <ui-field [label]="t('shareForm.permission')" [field]="form.permission">
        <select uiSelect id="permission" [formField]="form.permission">
          <option value="VIEW">{{ t('shareForm.VIEW') }}</option>
          <option value="EDIT">{{ t('shareForm.EDIT') }}</option>
        </select>
      </ui-field>
    </div>
    <div uiModalFooter class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
      <button uiButton variant="ghost" class="w-full sm:w-auto" type="button" (click)="closeModal.emit(undefined)">
        {{ t('shareForm.cancel') }}
      </button>
      <button uiButton variant="primary" class="w-full sm:w-auto" type="submit" [loading]="saving()" [disabled]="saving()">
        {{ t('shareForm.submit') }}
      </button>
    </div>
  </form>`,
})
export default class FileShareForm {
  public data = input.required<{ fileId: string; shareTargets?: ShareTargets }>();
  public closeModal = output<{ shared: boolean } | undefined>();
  private fb = inject(NonNullableFormBuilder);
  private http = inject(HttpClient);
  private toast = inject(Toast);
  private store = inject(Store);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(FILES_TEXTS);
  protected readonly saving = signal(false);

  private fileShareModel = signal<FileShareFormData>({
    targetType: 'COURSE',
    targetId: '',
    courseId: '',
    permission: 'VIEW',
  });

  public form = form(this.fileShareModel, (schemaPath) => {
    required(schemaPath.targetType, { message: () => this.t('shareForm.targetTypeRequired') });
    required(schemaPath.permission, { message: () => this.t('shareForm.permissionRequired') });
  });

  public targetIds = signal<string[]>([]);
  public removedTargetIds = signal<string[]>([]);
  public hasTargets = computed(() => this.targetIds().length > 0);

  public coursesResource = httpResource<Array<{ id: string; name: string }>>(
    () => {
      const schoolId = this.store.currentSchoolId();
      if (!schoolId) {
        return undefined;
      }
      return `/api/v1/courses/by-school/${schoolId}`;
    },
    { defaultValue: [] },
  );

  protected readonly courses = computed(() => loaded(this.coursesResource) ?? []);

  constructor() {
    effect(() => {
      const targetType = this.form.targetType().value();
      const existingTargets = this.data().shareTargets?.[targetType]?.ids ?? [];
      this.targetIds.set(existingTargets);
      this.removedTargetIds.set([]);

      this.form.targetId().value.set('');
      this.form.courseId().value.set('');
    });

    afterRenderEffect(() => {
      const initialTargetType = this.form.targetType().value();
      const initialTargets = this.data().shareTargets?.[initialTargetType]?.ids ?? [];
      this.targetIds.set(initialTargets);
      this.removedTargetIds.set([]);
    });
  }

  addTarget() {
    const formValue = this.form().value();
    const targetId = formValue.targetType === 'COURSE' ? (formValue.courseId?.trim() ?? '') : formValue.targetId.trim();

    if (!targetId) {
      this.toast.showError(this.t('shareForm.invalidId'));
      return;
    }
    this.targetIds.update((current) => {
      if (current.includes(targetId)) {
        return current;
      }
      return [...current, targetId];
    });
    this.removedTargetIds.update((current) => current.filter((id) => id !== targetId));
    this.form.targetId().value.set('');
    this.form.courseId().value.set('');
  }

  removeTarget(targetId: string) {
    this.targetIds.update((current) => current.filter((id) => id !== targetId));
    const initialTargets = this.data().shareTargets?.[this.form.targetType().value()]?.ids ?? [];
    if (initialTargets.includes(targetId)) {
      this.removedTargetIds.update((current) => {
        if (current.includes(targetId)) {
          return current;
        }
        return [...current, targetId];
      });
    }
  }

  targetLabel(id: string) {
    const targetType = this.form.targetType().value();
    const labels = this.data().shareTargets?.[targetType]?.labels ?? {};
    if (labels[id]) {
      return labels[id];
    }
    if (targetType !== 'COURSE') {
      return id;
    }
    const course = this.courses().find((item) => item.id === id);
    return course?.name ?? id;
  }

  onSubmit(event: Event) {
    event.preventDefault();
    if (this.saving()) return;
    if (!this.hasTargets()) {
      this.toast.showError(this.t('shareForm.noTargets'));
      return;
    }

    if (this.form().invalid()) {
      this.toast.showError(this.t('shareForm.invalid'));
      return;
    }

    const { targetType, permission } = this.form().value();
    const fileId = this.data().fileId;
    const initialTargets = this.data().shareTargets?.[targetType]?.ids ?? [];
    const currentTargets = this.targetIds();
    const removedTargets = this.removedTargetIds();
    const newTargets = currentTargets.filter((targetId) => !initialTargets.includes(targetId));

    const shareMutations = newTargets.map((targetId) =>
      this.http.post('/api/v1/files/share', {
        fileId,
        targetType,
        targetId,
        permission,
      }),
    );

    const removeMutations = removedTargets.map((targetId) =>
      this.http.post('/api/v1/files/share/remove', {
        fileId,
        targetType,
        targetId,
      }),
    );

    const mutations = [...shareMutations, ...removeMutations];
    if (mutations.length === 0) {
      this.toast.showError(this.t('shareForm.noChanges'));
      return;
    }

    this.saving.set(true);
    forkJoin(mutations).subscribe({
      next: () => {
        this.toast.showSuccess(this.t('shareForm.saved'));
        this.closeModal.emit({ shared: true });
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.toast.showError(refusalText(error, this.t('shareForm.failed')));
      },
    });
  }
}
