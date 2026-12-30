import { AppDatePipe, Alert, Button, Icon, Spinner, Toast, UiIconName, Formats } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import AssignmentDropzone, { UploadedFile } from './assignment-dropzone';
import { fileSize } from '../core/formatting';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { ASSIGNMENTS_TEXTS } from './i18n/assignments.texts';

interface MySubmission {
  id: string;
  submittedAt: string;
  file: { id: string; name: string; mimeType: string; size: number };
}

@Component({
  selector: 'app-assignment-submission-form',
  imports: [AppDatePipe, Alert, Spinner, Button, AssignmentDropzone, Icon],
  template: `
    <div class="space-y-4">
      @if (submissionResource.isLoading()) {
        <div class="flex items-center justify-center py-8">
          <span uiSpinner></span>
        </div>
      } @else if (submissionResource.error()) {
        <!-- Not the dropzone: they may have handed in already. -->
        <div uiAlert tone="danger" role="alert">
          <span>{{ t('submission.loadFailed') }}</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="submissionResource.reload()">
            {{ t('retry') }}
          </button>
        </div>
      } @else if (submission(); as submission) {
        <div uiAlert tone="success">
          <ui-icon name="circle-check" />
          <div>
            <h3 class="font-bold">{{ t('submission.done') }}</h3>
            <p class="text-sm">
              {{ t('submission.submittedOn', { date: (submission.submittedAt | appDate: 'dateTime') }) }}
            </p>
          </div>
        </div>
        <div class="flex items-center justify-between p-4 bg-surface-0 rounded-lg">
          <div class="flex items-center gap-3">
            <ui-icon [name]="getFileIcon(submission.file.mimeType)" class="text-2xl" />
            <div>
              <p class="font-medium">{{ submission.file.name }}</p>
              <p class="text-sm text-ink-subtle">
                {{ formatBytes(submission.file.size) }}
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button
              uiButton
              [loading]="isDownloading()"
              variant="ghost"
              size="sm"
              (click)="downloadFile(submission.file.id)"
              [attr.aria-label]="t('submission.download', { file: submission.file.name })"
              [disabled]="isDownloading()"
            >
              @if (!isDownloading()) {
                <ui-icon name="download" />
              }
            </button>
            <button
              uiButton
              [loading]="isDeleting()"
              variant="ghost"
              size="sm"
              class="text-error"
              (click)="deleteSubmission(submission.id)"
              [attr.aria-label]="t('submission.delete', { file: submission.file.name })"
              [disabled]="isDeleting()"
            >
              @if (!isDeleting()) {
                <ui-icon name="trash-2" />
              }
            </button>
          </div>
        </div>
        <p class="text-sm text-ink-muted">{{ t('submission.replace') }}</p>
      } @else {
        <app-assignment-dropzone [maxSize]="maxFileSize" (filesChange)="onFilesChange($event)" />
        @if (selectedFiles().length > 0) {
          <button
            uiButton
            [loading]="isUploading()"
            variant="primary"
            class="w-full"
            (click)="submitAssignment()"
            [disabled]="isUploading()"
          >
            @if (isUploading()) {
              {{ t('submission.uploading') }}
            } @else {
              <ui-icon name="upload" />
              {{ t('submission.handIn') }}
            }
          </button>
        }
      }
    </div>
  `,
})
export default class AssignmentSubmissionForm {
  protected readonly formats = inject(Formats);
  assignmentId = input.required<string>();

  private http = inject(HttpClient);
  private toast = inject(Toast);
  protected readonly t = inject(I18n).area(ASSIGNMENTS_TEXTS);

  selectedFiles = signal<UploadedFile[]>([]);
  isUploading = signal(false);
  isDeleting = signal(false);
  isDownloading = signal(false);

  maxFileSize = 50 * 1024 * 1024; // 50MB

  submissionResource = httpResource<MySubmission | null>(() => {
    const assignmentId = this.assignmentId();
    if (!assignmentId) return undefined;
    return {
      url: '/api/v1/assignment-submissions/mine',
      params: { assignmentId },
    };
  });

  protected readonly submission = computed(() => loaded(this.submissionResource));

  onFilesChange(files: UploadedFile[]) {
    this.selectedFiles.set(files);
  }

  async submitAssignment() {
    const files = this.selectedFiles();
    if (files.length === 0) {
      this.toast.showError(this.t('submission.chooseFile'));
      return;
    }

    const file = files[0].file;
    const mimeType = file.type || 'application/octet-stream';

    this.isUploading.set(true);

    try {
      const payload = await firstValueFrom(
        this.http.post<{ uploadUrl: string; storageKey: string }>('/api/v1/assignment-submissions/upload-url', {
          assignmentId: this.assignmentId(),
          fileName: file.name,
          mimeType,
        }),
      );

      // Storage answers in its own words, and a lost connection in the browser's: neither is shown.
      const stored = await fetch(payload.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: file,
      }).then(
        (response) => response.ok,
        () => false,
      );
      if (!stored) {
        this.toast.showError(this.t('submission.uploadFailed'));
        return;
      }

      await firstValueFrom(
        this.http.post('/api/v1/assignment-submissions', {
          assignmentId: this.assignmentId(),
          fileName: file.name,
          mimeType,
          fileSize: file.size,
          storageKey: payload.storageKey,
        }),
      );

      this.toast.showSuccess(this.t('submission.handedIn'));
      this.selectedFiles.set([]);
      this.submissionResource.reload();
    } catch (error: unknown) {
      console.error(error);
      this.toast.showError(apiErrorMessage(error, this.t('submission.handInFailed')));
    } finally {
      this.isUploading.set(false);
    }
  }

  deleteSubmission(submissionId: string) {
    this.isDeleting.set(true);

    firstValueFrom(this.http.delete(`/api/v1/assignment-submissions/${submissionId}`))
      .then(() => {
        this.toast.showSuccess(this.t('submission.deleted'));
        this.submissionResource.reload();
      })
      .catch((error) => {
        console.error(error);
        this.toast.showError(apiErrorMessage(error, this.t('submission.deleteFailed')));
      })
      .finally(() => this.isDeleting.set(false));
  }

  downloadFile(fileId: string) {
    this.isDownloading.set(true);

    firstValueFrom(this.http.get<{ downloadUrl: string }>(`/api/v1/assignment-submissions/download-url/${fileId}`))
      .then((result) => {
        if (result.downloadUrl) {
          window.open(result.downloadUrl, '_blank');
        }
      })
      .catch((error) => {
        console.error(error);
        this.toast.showError(apiErrorMessage(error, this.t('submission.downloadFailed')));
      })
      .finally(() => this.isDownloading.set(false));
  }

  getFileIcon(mimeType: string): UiIconName {
    if (mimeType.includes('pdf')) return 'file-text';
    if (mimeType.includes('image')) return 'image';
    if (mimeType.includes('word') || mimeType.includes('document')) return 'file-text';
    if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return 'sheet';
    return 'file';
  }

  formatBytes(bytes: number): string {
    return fileSize(this.formats.current(), bytes);
  }
}
