import { Button, ModalFooter, Toast, UiField, UiSelect, Formats } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, output, signal } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { from, switchMap } from 'rxjs';
import { fileSize } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { refusalText } from '../gradebook/refusal-text';
import { COURSE_TEXTS } from './i18n/course.texts';

type UploadResult = { created: boolean };

@Component({
  selector: 'app-course-file-upload-form',
  imports: [UiField, UiSelect, Button, FormField, ModalFooter],
  template: `<form (submit)="onSubmit($event)">
    <div class="flex flex-col gap-4">
      <ui-field [label]="t('upload.file')">
        <input id="file" type="file" class="file-input file-input-primary w-full" (change)="onFileSelected($event)" />
        @if (selectedFile) {
          <p class="text-sm text-ink-muted mt-1">{{ selectedFile.name }} · {{ formatBytes(selectedFile.size) }}</p>
        }
      </ui-field>
      <ui-field [label]="t('upload.permission')" [field]="form.permission">
        <select uiSelect id="permission" [formField]="form.permission">
          <option value="VIEW">{{ t('upload.VIEW') }}</option>
          <option value="EDIT">{{ t('upload.EDIT') }}</option>
        </select>
      </ui-field>
    </div>
    <div uiModalFooter class="flex justify-end gap-2">
      <button uiButton variant="ghost" type="button" (click)="closeModal.emit(undefined)">{{ t('cancel') }}</button>
      <button uiButton variant="primary" type="submit" [loading]="saving()">{{ t('upload.submit') }}</button>
    </div>
  </form>`,
})
export default class CourseFileUploadForm {
  protected readonly formats = inject(Formats);
  public data = input.required<{ courseId: string }>();
  public closeModal = output<UploadResult | undefined>();
  private http = inject(HttpClient);
  private toast = inject(Toast);
  protected readonly t = inject(I18n).area(COURSE_TEXTS);
  protected readonly saving = signal(false);

  public selectedFile: File | null = null;

  formModel = signal<{ permission: 'VIEW' | 'EDIT' }>({ permission: 'VIEW' });

  public form = form(this.formModel, (schemaPath) => {
    required(schemaPath.permission);
  });

  onFileSelected(event: Event) {
    const inputElement = event.target as HTMLInputElement;
    this.selectedFile = inputElement.files?.[0] ?? null;
  }

  onSubmit(event: Event) {
    event.preventDefault();
    if (this.saving()) return;
    if (!this.selectedFile) {
      this.toast.showError(this.t('upload.choose'));
      return;
    }

    if (this.form().invalid()) {
      this.toast.showError(this.t('upload.invalid'));
      return;
    }

    const { permission } = this.formModel();
    const mimeType = this.selectedFile.type || 'application/octet-stream';
    this.saving.set(true);

    this.http
      .post<{ uploadUrl: string; storageKey: string }>('/api/v1/files/upload-url', {
        courseId: this.data().courseId,
        fileName: this.selectedFile.name,
        mimeType,
      })
      .pipe(
        switchMap((payload) => {
          if (!payload?.uploadUrl || !payload?.storageKey) {
            throw new Error('No upload URL returned.');
          }
          return from(
            fetch(payload.uploadUrl, {
              method: 'PUT',
              headers: { 'Content-Type': mimeType },
              body: this.selectedFile,
            }).then((response) => {
              if (!response.ok) {
                throw new Error('Upload failed.');
              }
              return payload;
            }),
          );
        }),
        switchMap((payload) =>
          this.http.post<{ id: string }>('/api/v1/files', {
            name: this.selectedFile?.name ?? '',
            mimeType,
            size: this.selectedFile?.size ?? 0,
            storageKey: payload.storageKey,
          }),
        ),
        switchMap((created) =>
          this.http.post('/api/v1/files/share', {
            fileId: created.id,
            targetType: 'COURSE',
            targetId: this.data().courseId,
            permission,
          }),
        ),
      )
      .subscribe({
        next: () => {
          this.toast.showSuccess(this.t('upload.uploaded'));
          this.closeModal.emit({ created: true });
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.toast.showError(refusalText(error, this.t('upload.failed')));
        },
      });
  }

  formatBytes(bytes: number) {
    return fileSize(this.formats.current(), bytes);
  }
}
