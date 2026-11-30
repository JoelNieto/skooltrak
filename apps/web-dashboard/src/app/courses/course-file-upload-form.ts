import { Button, ModalFooter, Toast, UiField, UiSelect } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, output, signal } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { from, switchMap } from 'rxjs';

type UploadResult = { created: boolean };

@Component({
  selector: 'app-course-file-upload-form',
  imports: [UiField, UiSelect, Button, FormField, ModalFooter],
  template: `<form (submit)="onSubmit($event)">
    <div class="flex flex-col gap-4">
      <ui-field label="Archivo">
        <input id="file" type="file" class="file-input file-input-primary w-full" (change)="onFileSelected($event)" />
        @if (selectedFile) {
          <p class="text-sm text-ink-muted mt-1">{{ selectedFile.name }} · {{ formatBytes(selectedFile.size) }}</p>
        }
      </ui-field>
      <ui-field label="Permiso" [field]="form.permission">
        <select uiSelect id="permission" [formField]="form.permission">
          <option value="VIEW">Solo ver</option>
          <option value="EDIT">Puede editar</option>
        </select>
      </ui-field>
    </div>
    <div uiModalFooter class="flex justify-end gap-2">
      <button uiButton variant="ghost" type="button" (click)="closeModal.emit(undefined)">Cancelar</button>
      <button uiButton variant="primary" type="submit">Subir</button>
    </div>
  </form>`,
})
export default class CourseFileUploadForm {
  public data = input.required<{ courseId: string }>();
  public closeModal = output<UploadResult | undefined>();
  private http = inject(HttpClient);
  private toast = inject(Toast);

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
    if (!this.selectedFile) {
      this.toast.showError('Selecciona un archivo para subir.');
      return;
    }

    if (this.form().invalid()) {
      this.toast.showError('Formulario invalido');
      return;
    }

    const { permission } = this.formModel();
    const mimeType = this.selectedFile.type || 'application/octet-stream';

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
          this.toast.showSuccess('Archivo cargado correctamente');
          this.closeModal.emit({ created: true });
        },
        error: (error) => {
          console.error(error);
          this.toast.showError('Error al subir archivo');
        },
      });
  }

  formatBytes(bytes: number) {
    if (bytes === 0) {
      return '0 B';
    }
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const value = bytes / Math.pow(k, i);
    return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${sizes[i]}`;
  }
}
