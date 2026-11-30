import { Alert, Badge, Button, Icon, Spinner, Toast, UiInput, UiSelect } from '#/ui';
import { InboxCategory, InboxHandler } from '@/shared';
import { ChangeDetectionStrategy, Component, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from '../../communication/channel-form';
import { CommunicationApi } from '../../communication/communication-api';

/**
 * COM-004 FR .16, BR .13: the categories parents choose from when they write to this school's inbox.
 * Admins add, rename, reorder and (de)activate them, and may send a category's new questions straight
 * to one of the school's handlers. A category with conversations can only be deactivated.
 */
@Component({
  selector: 'app-school-inbox-categories',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Badge, Button, Icon, Spinner, UiInput, UiSelect, FormsModule],
  template: `
    <div class="bg-surface-1 border-line p-4 rounded-lg grid gap-4" data-testid="school-inbox-categories">
      <div>
        <h3 class="text-base/7 font-semibold">Categorías de la bandeja</h3>
        <p class="mt-1 max-w-2xl text-sm/6 text-ink-muted">
          Los acudientes eligen una al escribir. Si le asignas una persona, sus preguntas nuevas le llegan directamente.
        </p>
      </div>

      @if (data.isLoading() && !data.hasValue()) {
        <div class="flex justify-center py-6"><span uiSpinner></span></div>
      } @else if (data.error()) {
        <div uiAlert tone="danger">No se pudieron cargar las categorías.</div>
      } @else if (data.value(); as d) {
        <ul class="grid gap-2" aria-label="Categorías">
          @for (c of d.categories; track c.id; let first = $first; let last = $last) {
            <li class="grid gap-2 rounded-lg border border-line px-3 py-2 sm:grid-cols-[1fr_auto] sm:items-center">
              <div class="flex flex-wrap items-center gap-2 min-w-0">
                <span class="font-medium text-ink-strong">{{ c.name }}</span>
                @if (!c.active) {
                  <span uiBadge tone="neutral" size="sm">Inactiva</span>
                }
                @if (c.conversations) {
                  <span class="text-xs text-ink-muted">{{ c.conversations }} conversaciones</span>
                }
              </div>
              <div class="flex flex-wrap items-center gap-1">
                <select
                  uiSelect
                  [attr.aria-label]="'Asignar automáticamente ' + c.name"
                  [ngModel]="c.defaultAssignee?.id ?? ''"
                  (ngModelChange)="setDefault(c, $event)"
                  [disabled]="busy()"
                >
                  <option value="">Sin asignación automática</option>
                  @for (h of d.handlers; track h.userId) {
                    <option [value]="h.userId">{{ h.name }}</option>
                  }
                </select>
                <button
                  uiButton
                  variant="ghost"
                  size="sm"
                  type="button"
                  [attr.aria-label]="'Subir ' + c.name"
                  [disabled]="first || busy()"
                  (click)="move(c, 'UP')"
                >
                  <ui-icon name="arrow-up" />
                </button>
                <button
                  uiButton
                  variant="ghost"
                  size="sm"
                  type="button"
                  [attr.aria-label]="'Bajar ' + c.name"
                  [disabled]="last || busy()"
                  (click)="move(c, 'DOWN')"
                >
                  <ui-icon name="arrow-down" />
                </button>
                <button uiButton variant="ghost" size="sm" type="button" [disabled]="busy()" (click)="toggle(c)">
                  {{ c.active ? 'Desactivar' : 'Activar' }}
                </button>
                @if (!c.conversations) {
                  <button
                    uiButton
                    variant="ghost"
                    size="sm"
                    type="button"
                    [attr.aria-label]="'Eliminar ' + c.name"
                    [disabled]="busy()"
                    (click)="remove(c)"
                  >
                    <ui-icon name="trash-2" />
                  </button>
                }
              </div>
            </li>
          }
        </ul>
        <form class="flex flex-wrap items-end gap-2" (submit)="add($event)" aria-label="Agregar categoría">
          <input
            uiInput
            name="name"
            aria-label="Nueva categoría"
            placeholder="Nueva categoría (por ejemplo: Uniformes)"
            maxlength="40"
            class="flex-1 min-w-60"
            [ngModel]="name()"
            (ngModelChange)="name.set($event)"
          />
          <button uiButton variant="primary" size="sm" type="submit" [disabled]="!name().trim() || busy()">
            <ui-icon name="circle-plus" /> Agregar
          </button>
        </form>
      }
    </div>
  `,
})
export class SchoolInboxCategories {
  #api = inject(CommunicationApi);
  #toast = inject(Toast);

  readonly schoolId = input.required<string>();
  readonly name = signal('');
  readonly busy = signal(false);

  readonly data = resource({
    params: () => ({ schoolId: this.schoolId() }),
    loader: async ({ params }): Promise<{ categories: InboxCategory[]; handlers: InboxHandler[] }> => {
      const [categories, { handlers }] = await Promise.all([
        this.#api.inboxCategories(params.schoolId),
        this.#api.inboxHandlers(params.schoolId),
      ]);
      return { categories, handlers };
    },
  });

  async add(event: Event) {
    event.preventDefault();
    const name = this.name().trim();
    if (!name) return;
    if (await this.#run(() => this.#api.createInboxCategory(this.schoolId(), { name }), 'Categoría agregada'))
      this.name.set('');
  }

  setDefault(c: InboxCategory, userId: string) {
    return this.#run(
      () => this.#api.updateInboxCategory(this.schoolId(), c.id, { defaultAssigneeUserId: userId || null }),
      userId ? 'Asignación automática guardada' : 'Asignación automática quitada',
    );
  }

  move(c: InboxCategory, move: 'UP' | 'DOWN') {
    return this.#run(() => this.#api.updateInboxCategory(this.schoolId(), c.id, { move }), 'Orden actualizado');
  }

  toggle(c: InboxCategory) {
    return this.#run(
      () => this.#api.updateInboxCategory(this.schoolId(), c.id, { active: !c.active }),
      c.active ? 'Categoría desactivada' : 'Categoría activada',
    );
  }

  remove(c: InboxCategory) {
    return this.#run(() => this.#api.removeInboxCategory(this.schoolId(), c.id), 'Categoría eliminada');
  }

  async #run(action: () => Promise<unknown>, success: string): Promise<boolean> {
    this.busy.set(true);
    try {
      await action();
      this.#toast.showSuccess(success);
      return true;
    } catch (e) {
      this.#toast.showError(errorMessage(e));
      return false;
    } finally {
      this.busy.set(false);
      this.data.reload();
    }
  }
}
