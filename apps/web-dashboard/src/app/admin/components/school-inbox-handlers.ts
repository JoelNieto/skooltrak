import { Alert, Button, EmptyState, Icon, Spinner, Toast, UiSelect } from '#/ui';
import { ChangeDetectionStrategy, Component, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from '../../communication/channel-form';
import { CommunicationApi } from '../../communication/communication-api';

/**
 * COM-004 FR .15: the people who answer this school's inbox (*Personal de la escuela*). Admins add
 * users whose role grants COMMUNICATION_INBOX (the *Personal administrativo* role does). Until the
 * school has at least one, parents can't write to it (BR-COM-004.4).
 */
@Component({
  selector: 'app-school-inbox-handlers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Button, EmptyState, Icon, Spinner, UiSelect, FormsModule],
  template: `
    <div class="bg-surface-1 border-line p-4 rounded-lg grid gap-4" data-testid="school-inbox-handlers">
      <div>
        <h3 class="text-base/7 font-semibold">Bandeja de la escuela</h3>
        <p class="mt-1 max-w-2xl text-sm/6 text-ink-muted">
          Quiénes responden las preguntas generales de los acudientes. Los acudientes ven sus respuestas como «Personal
          de la escuela», sin su nombre. Los administradores siempre pueden verla.
        </p>
      </div>

      @if (data.isLoading() && !data.hasValue()) {
        <div class="flex justify-center py-6"><span uiSpinner></span></div>
      } @else if (data.error()) {
        <div uiAlert tone="danger">No se pudo cargar quién atiende la bandeja.</div>
      } @else if (data.value(); as d) {
        @if (!d.handlers.length) {
          <div uiAlert tone="warning">
            Nadie atiende la bandeja todavía, así que los acudientes no pueden escribir a la escuela.
          </div>
        }
        <ul class="grid gap-2" aria-label="Personas que atienden la bandeja">
          @for (h of d.handlers; track h.userId) {
            <li class="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
              <span class="min-w-0">
                <span class="block font-medium text-ink-strong truncate">{{ h.name }}</span>
                <span class="block text-xs text-ink-muted truncate">{{ h.email }}</span>
              </span>
              <button
                uiButton
                variant="ghost"
                size="sm"
                type="button"
                [attr.aria-label]="'Quitar a ' + h.name"
                [disabled]="busy()"
                (click)="remove(h.userId)"
              >
                <ui-icon name="trash-2" /> Quitar
              </button>
            </li>
          }
        </ul>

        @if (d.candidates.length) {
          <form class="flex flex-wrap items-end gap-2" (submit)="add($event)" aria-label="Agregar a la bandeja">
            <label class="grid gap-1 text-sm min-w-60 flex-1">
              <span class="font-medium text-ink-strong">Agregar persona</span>
              <select uiSelect name="candidate" [ngModel]="candidate()" (ngModelChange)="candidate.set($event)">
                <option value="" disabled>Seleccionar…</option>
                @for (c of d.candidates; track c.userId) {
                  <option [value]="c.userId">{{ c.name }} · {{ c.email }}</option>
                }
              </select>
            </label>
            <button uiButton variant="primary" size="sm" type="submit" [disabled]="!candidate() || busy()">
              <ui-icon name="user-plus" /> Agregar
            </button>
          </form>
        } @else if (!d.handlers.length) {
          <lib-empty-state
            title="No hay personal administrativo"
            description="Para atender la bandeja, la persona necesita el rol «Personal administrativo» (o uno con el permiso de bandeja)."
            icon="inbox"
          />
        }
      }
    </div>
  `,
})
export class SchoolInboxHandlers {
  #api = inject(CommunicationApi);
  #toast = inject(Toast);

  readonly schoolId = input.required<string>();
  readonly candidate = signal('');
  readonly busy = signal(false);

  readonly data = resource({
    params: () => ({ schoolId: this.schoolId() }),
    loader: ({ params }) => this.#api.inboxHandlers(params.schoolId),
  });

  async add(event: Event) {
    event.preventDefault();
    const userId = this.candidate();
    if (!userId) return;
    await this.#run(() => this.#api.addInboxHandler(this.schoolId(), userId), 'Persona agregada a la bandeja');
    this.candidate.set('');
  }

  remove(userId: string) {
    return this.#run(() => this.#api.removeInboxHandler(this.schoolId(), userId), 'Persona quitada de la bandeja');
  }

  async #run(action: () => Promise<unknown>, success: string) {
    this.busy.set(true);
    try {
      await action();
      this.#toast.showSuccess(success);
      this.data.reload();
    } catch (e) {
      this.#toast.showError(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
