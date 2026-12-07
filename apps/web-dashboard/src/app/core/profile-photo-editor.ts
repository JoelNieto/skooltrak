import { Button, Confirmation, Icon, Toast } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { ImageCroppedEvent, ImageCropperComponent } from 'ngx-image-cropper';
import { firstValueFrom } from 'rxjs';
import { PersonPhoto } from './person-photo';
import { croppedPhotoType, PHOTO_ERROR, PHOTO_TYPES, PhotoKind, photoFileError, photoUrl, proposalUrl } from './profile-photo';

/**
 * Upload, replace and remove the official photo of a student or teacher (PPL-001 FR .7 / .8). The
 * picture is cropped square in the browser, uploaded straight to storage with a presigned URL and
 * then attached to the record. Render it only when the server's `sections.photo` is `edit`.
 *
 * In `proposal` mode (a guardian on their child's profile, PPL-001 FR .11, `sections.photoProposal`
 * is `propose`) the same crop flow sends the picture as a proposal for the school to review: no
 * current photo, no removal, and `replaceMessage` (when set) asks before replacing a pending one.
 */
@Component({
  selector: 'app-profile-photo-editor',
  imports: [ImageCropperComponent, Button, Icon, PersonPhoto],
  template: `
    <div class="flex items-center gap-4">
      @if (!proposal()) {
        <app-person-photo [url]="currentUrl()" [name]="name()" [initials]="initials()" [color]="color()" size="lg" />
      }
      <div class="flex flex-col gap-2">
        <input
          #fileInput
          type="file"
          class="hidden"
          [accept]="accept"
          aria-label="Elegir foto"
          (change)="onFileSelected($event)"
        />
        <div class="flex flex-wrap gap-2">
          <button uiButton size="sm" type="button" [loading]="busy()" (click)="fileInput.click()">
            <ui-icon name="upload" />
            {{ proposal() ? 'Proponer foto' : currentUrl() ? 'Reemplazar foto' : 'Subir foto' }}
          </button>
          @if (!proposal() && currentUrl()) {
            <button uiButton variant="ghost" size="sm" type="button" [disabled]="busy()" (click)="remove()">
              Quitar foto
            </button>
          }
        </div>
        <p class="text-xs text-ink-subtle">JPG, PNG o WebP de hasta 5 MB. Se recorta en cuadrado.</p>
      </div>
    </div>

    @if (changeEvent()) {
      <div class="mt-4 rounded-lg bg-surface-0 p-4">
        <h3 class="mb-1 font-medium">Recortar foto</h3>
        <p class="mb-4 text-sm text-ink-muted">Ajusta el área de recorte. La foto debe ser cuadrada (1:1).</p>
        <div class="flex flex-col gap-6 lg:flex-row">
          <div class="min-w-0 flex-1">
            <image-cropper
              [imageChangedEvent]="changeEvent()"
              [aspectRatio]="1"
              [resizeToWidth]="512"
              [roundCropper]="false"
              format="webp"
              (imageCropped)="onCropped($event)"
              (loadImageFailed)="onLoadFailed()"
            />
          </div>
          <div class="flex flex-col items-center gap-3 lg:w-48">
            <span class="text-sm font-medium text-ink-muted">Vista previa</span>
            <div class="h-32 w-32 overflow-hidden rounded-full border-2 border-line bg-surface-1">
              @if (previewUrl()) {
                <img [src]="previewUrl()" alt="Vista previa de la foto" class="h-full w-full object-cover" />
              }
            </div>
          </div>
        </div>
        <div class="mt-4 flex justify-end gap-2">
          <button uiButton variant="ghost" type="button" (click)="cancelCrop()">Cancelar</button>
          <button uiButton variant="primary" type="button" [disabled]="!blob() || busy()" (click)="apply()">
            Aplicar
          </button>
        </div>
      </div>
    }
  `,
})
export class ProfilePhotoEditor {
  readonly kind = input<PhotoKind>('students');
  /** Send the picture as a guardian's proposal instead of setting the official photo. */
  readonly proposal = input(false);
  /** In proposal mode: when set, confirm with this message before sending (a pending proposal is replaced). */
  readonly replaceMessage = input<string | null>(null);
  readonly personId = input.required<string>();
  readonly name = input.required<string>();
  readonly initials = input.required<string>();
  readonly color = input<string | null | undefined>(null);
  /** Emits whether the record has a photo after an upload or removal. */
  readonly changed = output<boolean>();

  private readonly http = inject(HttpClient);
  private readonly toasts = inject(Toast);
  private readonly confirmation = inject(Confirmation);

  protected readonly accept = PHOTO_TYPES.join(',');
  protected readonly busy = signal(false);
  protected readonly changeEvent = signal<Event | null>(null);
  protected readonly previewUrl = signal('');
  protected readonly blob = signal<Blob | null>(null);
  private readonly version = signal(0);

  private readonly photo = httpResource<{ url: string }>(() => {
    this.version();
    return this.personId() && !this.proposal() ? { url: photoUrl(this.kind(), this.personId()) } : undefined;
  });
  protected readonly currentUrl = computed(() => (this.photo.hasValue() ? this.photo.value().url || null : null));

  protected onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (photoFileError(file)) {
      this.toasts.showError(PHOTO_ERROR);
      (event.target as HTMLInputElement).value = '';
      return;
    }
    this.changeEvent.set(event);
  }

  protected onCropped(event: ImageCroppedEvent): void {
    if (!event.blob) return;
    this.blob.set(event.blob);
    this.revokePreview();
    this.previewUrl.set(URL.createObjectURL(event.blob));
  }

  protected onLoadFailed(): void {
    this.toasts.showError(PHOTO_ERROR);
    this.cancelCrop();
  }

  protected cancelCrop(): void {
    this.changeEvent.set(null);
    this.blob.set(null);
    this.revokePreview();
    this.previewUrl.set('');
  }

  private revokePreview(): void {
    if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl());
  }

  protected async apply(): Promise<void> {
    const blob = this.blob();
    if (!blob) return;
    const mimeType = croppedPhotoType(blob);
    if (photoFileError({ type: mimeType, size: blob.size })) {
      this.toasts.showError(PHOTO_ERROR);
      return;
    }
    const message = this.replaceMessage();
    if (this.proposal() && message) {
      const confirmed = await firstValueFrom(
        this.confirmation.confirm({ title: 'Reemplazar propuesta', message, confirmText: 'Reemplazar', severity: 'warning' }),
      );
      if (!confirmed) return;
    }
    this.busy.set(true);
    try {
      const base = this.proposal() ? proposalUrl(this.personId()) : photoUrl(this.kind(), this.personId());
      const { uploadUrl, storageKey } = await firstValueFrom(
        this.http.post<{ uploadUrl: string; storageKey: string }>(`${base}/upload-url`, { mimeType, size: blob.size }),
      );
      // The size and type are signed into the URL, so the body must match what was declared.
      const response = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': mimeType }, body: blob });
      if (!response.ok) throw new Error('upload failed');
      await firstValueFrom(this.proposal() ? this.http.post(base, { storageKey }) : this.http.put(base, { storageKey }));
      this.cancelCrop();
      this.version.update((v) => v + 1);
      this.changed.emit(true);
      this.toasts.showSuccess(this.proposal() ? 'Foto enviada para revisión' : 'Foto actualizada');
    } catch {
      this.toasts.showError('No se pudo subir la foto');
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.delete(photoUrl(this.kind(), this.personId())));
      this.version.update((v) => v + 1);
      this.changed.emit(false);
      this.toasts.showSuccess('Foto eliminada');
    } catch {
      this.toasts.showError('No se pudo quitar la foto');
    } finally {
      this.busy.set(false);
    }
  }
}
