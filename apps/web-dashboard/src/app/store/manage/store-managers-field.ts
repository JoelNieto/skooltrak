import { Alert, Button, Icon, Spinner, Toast, UiSelect } from '#/ui';
import { Component, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { StoreApiService, StoreManagerPerson } from '../store-api.service';

/**
 * The people who run a school's store (STO-001-S03, FR .8): the list, and for admins the picker
 * (staff and teachers of the organization) and *Quitar*. Managers see the list read-only.
 * Shared by the activation assistant (step *Encargados*) and Configuración.
 */
@Component({
  selector: 'app-store-managers-field',
  imports: [Alert, Button, FormsModule, Icon, Spinner, UiSelect],
  template: `
    <div class="grid gap-3" data-testid="store-managers">
      @if (managers.isLoading() && !managers.hasValue()) {
        <div class="flex justify-center py-4"><span uiSpinner></span></div>
      } @else if (managers.error()) {
        <div uiAlert tone="danger">No pudimos cargar a los encargados.</div>
      } @else {
        @if (!managers.value()?.length) {
          <p class="text-sm text-ink-muted" data-testid="store-managers-empty">
            Aún no hay encargados. La administración siempre puede manejar la tienda.
          </p>
        }
        <ul class="grid gap-2" aria-label="Encargados de la tienda">
          @for (m of managers.value(); track m.userId) {
            <li
              class="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2"
              data-testid="store-manager-row"
            >
              <span class="min-w-0">
                <span class="block truncate font-medium text-ink-strong">{{ m.name }}</span>
                <span class="block truncate text-xs text-ink-muted">{{ roleLabel(m) }}</span>
              </span>
              @if (editable()) {
                <button
                  uiButton
                  variant="ghost"
                  size="sm"
                  type="button"
                  [attr.aria-label]="'Quitar a ' + m.name"
                  [disabled]="busy()"
                  (click)="remove(m)"
                >
                  <ui-icon name="trash-2" /> Quitar
                </button>
              }
            </li>
          }
        </ul>
        @if (editable()) {
          @if (candidates.value()?.length) {
            <form class="flex flex-wrap items-end gap-2" (submit)="add($event)" aria-label="Agregar encargado">
              <label class="grid min-w-60 flex-1 gap-1 text-sm">
                <span class="font-medium text-ink-strong">Agregar encargado</span>
                <select
                  uiSelect
                  name="candidate"
                  data-testid="store-manager-select"
                  [ngModel]="candidate()"
                  (ngModelChange)="candidate.set($event)"
                >
                  <option value="" disabled>Seleccionar…</option>
                  @for (c of candidates.value(); track c.userId) {
                    <option [value]="c.userId">{{ c.name }} · {{ roleLabel(c) }}</option>
                  }
                </select>
              </label>
              <button
                uiButton
                variant="primary"
                size="sm"
                type="submit"
                data-testid="store-manager-add"
                [disabled]="!candidate() || busy()"
              >
                <ui-icon name="user-plus" /> Agregar
              </button>
            </form>
          } @else if (candidates.hasValue()) {
            <p class="text-sm text-ink-muted">No hay más personal ni docentes para agregar.</p>
          }
        }
      }
    </div>
  `,
})
export class StoreManagersField {
  readonly #api = inject(StoreApiService);
  readonly #toast = inject(Toast);

  readonly schoolId = input.required<string>();
  /** Only the administration changes the list (BR-STO-001.8). */
  readonly editable = input(false);

  protected readonly candidate = signal('');
  protected readonly busy = signal(false);

  protected readonly managers = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeManagers(params.id),
  });

  protected readonly candidates = rxResource({
    params: () => ({ id: this.schoolId(), editable: this.editable() }),
    stream: ({ params }) => (params.editable ? this.#api.storeManagerCandidates(params.id) : of([])),
  });

  protected roleLabel(p: StoreManagerPerson): string {
    return p.role === 'TEACHER' ? 'Docente' : 'Personal de la escuela';
  }

  protected add(event: Event): void {
    event.preventDefault();
    const userId = this.candidate();
    if (!userId) return;
    this.run(this.#api.addStoreManager(this.schoolId(), userId), 'Encargado agregado.');
    this.candidate.set('');
  }

  protected remove(person: StoreManagerPerson): void {
    this.run(this.#api.removeStoreManager(this.schoolId(), person.userId), `${person.name} ya no es encargado.`);
  }

  private run(call: ReturnType<StoreApiService['addStoreManager']>, success: string): void {
    this.busy.set(true);
    call.subscribe({
      next: () => {
        this.busy.set(false);
        this.managers.reload();
        this.candidates.reload();
        this.#toast.showSuccess(success);
      },
      error: (e) => {
        this.busy.set(false);
        this.#toast.showError(e?.error?.message ?? 'No pudimos cambiar a los encargados.');
      },
    });
  }
}
