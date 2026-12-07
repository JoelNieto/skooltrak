import { Button, Toast, UiInput, UiSelect } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, linkedSignal, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** A student's image consent as the profile returns it (PPL-001 FR .10). */
export type ConsentStatus = 'GRANTED' | 'DENIED' | 'PENDING';
export interface PhotoConsent {
  status: ConsentStatus;
  grantedBy: { id: string; name: string } | null;
  grantedAt: string | null;
}

export const CONSENT_OPTIONS: readonly { status: ConsentStatus; label: string }[] = [
  { status: 'GRANTED', label: 'Autorizado' },
  { status: 'DENIED', label: 'No autorizado' },
  { status: 'PENDING', label: 'Pendiente' },
];

export const CONSENT_GUARDIAN_REQUIRED = 'Elige el acudiente que dio la respuesta.';

/**
 * The badge the profile header shows next to a photo that is not authorised, or `null` when the photo
 * is authorised or not shown at all. Only callers who can see the photo despite the consent reach it.
 */
export function consentBadge(
  hasPhoto: boolean,
  consent: Pick<PhotoConsent, 'status'> | null | undefined,
): { label: string; tone: 'warning' | 'danger' } | null {
  if (!hasPhoto || !consent || consent.status === 'GRANTED') return null;
  return consent.status === 'DENIED'
    ? { label: 'Sin autorización', tone: 'danger' }
    : { label: 'Consentimiento pendiente', tone: 'warning' };
}

/** `YYYY-MM-DD` of an ISO timestamp (the consent date is stored at UTC midnight), or `''`. */
export function consentDateValue(iso: string | null | undefined): string {
  return iso ? new Date(iso).toISOString().slice(0, 10) : '';
}

/** The `PUT /students/:id/photo-consent` body: a guardian and date only for an answer, nothing for PENDING. */
export function consentRequest(status: ConsentStatus, guardianId: string, date: string) {
  if (status === 'PENDING') return { status };
  return { status, grantedByParentId: guardianId, ...(date ? { grantedAt: date } : {}) };
}

/** The Spanish refusal before sending, or `null` when the answer can be saved. */
export function consentError(status: ConsentStatus, guardianId: string, date: string, today: string): string | null {
  if (status === 'PENDING') return null;
  if (!guardianId) return CONSENT_GUARDIAN_REQUIRED;
  if (date && date > today) return 'La fecha no puede ser futura.';
  return null;
}

const localToday = () => {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, '0');
  return `${now.getFullYear()}-${month}-${`${now.getDate()}`.padStart(2, '0')}`;
};

/**
 * Records the image consent of a student: the answer, the guardian who gave it and the date. Saved on
 * its own, not with the rest of the form (like the photo). Render it only when `sections.photoConsent` is `edit`.
 */
@Component({
  selector: 'app-photo-consent',
  imports: [Button, UiInput, UiSelect],
  template: `
    <div class="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Consentimiento de imagen" class="flex flex-wrap gap-1">
        @for (option of options; track option.status) {
          <button
            type="button"
            role="radio"
            uiButton
            size="sm"
            [variant]="status() === option.status ? 'primary' : 'ghost'"
            [attr.aria-checked]="status() === option.status"
            (click)="status.set(option.status)"
          >
            {{ option.label }}
          </button>
        }
      </div>

      @if (status() !== 'PENDING') {
        <div class="sm:grid sm:grid-cols-2 sm:gap-4">
          <label class="flex flex-col gap-1 text-sm">
            <span class="font-medium text-ink-strong">Acudiente que respondió</span>
            <select uiSelect aria-label="Acudiente que respondió" [value]="guardianId()" (change)="onGuardian($event)">
              <option value="">---Seleccionar---</option>
              @for (guardian of guardians(); track guardian.id) {
                <option [value]="guardian.id" [selected]="guardian.id === guardianId()">{{ guardian.name }}</option>
              }
            </select>
          </label>
          <label class="flex flex-col gap-1 text-sm">
            <span class="font-medium text-ink-strong">Fecha</span>
            <input
              uiInput
              type="date"
              aria-label="Fecha de la respuesta"
              [max]="today"
              [value]="date()"
              (input)="date.set($any($event.target).value)"
            />
          </label>
        </div>
        @if (!guardians().length) {
          <p class="text-sm text-ink-muted">El alumno no tiene acudientes vinculados.</p>
        }
      }

      @if (error()) {
        <p class="text-sm text-error" role="alert">{{ error() }}</p>
      }
      <div class="flex justify-end">
        <button uiButton size="sm" type="button" [loading]="saving()" [disabled]="saving()" (click)="save()">
          Guardar consentimiento
        </button>
      </div>
    </div>
  `,
})
export class PhotoConsentEditor {
  readonly studentId = input.required<string>();
  /** What the profile returned; absent counts as pending. */
  readonly consent = input<PhotoConsent | null | undefined>(null);
  readonly guardians = input<readonly { id: string; name: string }[]>([]);
  readonly saved = output<PhotoConsent>();

  private readonly http = inject(HttpClient);
  private readonly toasts = inject(Toast);

  protected readonly options = CONSENT_OPTIONS;
  protected readonly today = localToday();
  protected readonly status = linkedSignal<ConsentStatus>(() => this.consent()?.status ?? 'PENDING');
  protected readonly guardianId = linkedSignal(() => this.consent()?.grantedBy?.id ?? '');
  protected readonly date = linkedSignal(() => consentDateValue(this.consent()?.grantedAt) || this.today);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected onGuardian(event: Event) {
    this.guardianId.set((event.target as HTMLSelectElement).value);
  }

  protected async save() {
    const problem = consentError(this.status(), this.guardianId(), this.date(), this.today);
    this.error.set(problem);
    if (problem) return;
    this.saving.set(true);
    try {
      const saved = await firstValueFrom(
        this.http.put<PhotoConsent>(
          `/api/v1/students/${this.studentId()}/photo-consent`,
          consentRequest(this.status(), this.guardianId(), this.date()),
        ),
      );
      this.saved.emit(saved);
      this.toasts.showSuccess('Consentimiento guardado');
    } catch (error: unknown) {
      const message = (error as { error?: { message?: string } })?.error?.message;
      this.error.set(message || 'No se pudo guardar el consentimiento.');
    } finally {
      this.saving.set(false);
    }
  }
}
