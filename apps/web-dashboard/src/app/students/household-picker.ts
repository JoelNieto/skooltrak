import { Badge, Button, Icon, UiField, UiInput } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, effect, input, model, signal } from '@angular/core';
import {
  EMPTY_NEW_HOUSEHOLD,
  HouseholdChoice,
  HouseholdOption,
  NewHouseholdDraft,
  newHouseholdIssues,
  optionGuardians,
  optionSummary,
  REVIEW_ADDRESS_LABEL,
  suggestHouseholdName,
} from './student-household';

/** Search needs this many characters before it asks the server. */
const MIN_SEARCH = 2;
const SEARCH_DELAY_MS = 250;

/**
 * Picks the household of a student (PPL-002 FR .9, BR .4): search the organization's households by family
 * name, guardian or sibling, or create a new one. Nothing is saved here: the choice goes to the form, which
 * sends it with the student.
 */
@Component({
  selector: 'app-household-picker',
  imports: [Badge, Button, Icon, UiField, UiInput],
  template: `
    @if (choice(); as chosen) {
      <div class="flex flex-col gap-3 rounded-box bg-surface-2 p-3" data-testid="household-choice">
        @if (chosen.kind === 'existing') {
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-strong">
                <ui-icon name="house" class="text-ink-muted" />
                {{ chosen.household.name }}
                @if (chosen.household.addressNeedsReview) {
                  <span uiBadge size="sm" tone="warning">{{ reviewLabel }}</span>
                }
              </p>
              <p class="text-sm text-ink-muted">{{ summary(chosen.household) }}</p>
              @if (guardiansOf(chosen.household); as names) {
                <p class="text-xs text-ink-muted">Acudientes: {{ names }}</p>
              }
            </div>
            <button type="button" uiButton variant="ghost" class="min-h-11" (click)="clear()">Cambiar</button>
          </div>
        } @else {
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-sm font-semibold text-ink-strong">Hogar nuevo</p>
            <button type="button" uiButton variant="ghost" class="min-h-11" (click)="clear()">Cancelar</button>
          </div>
          <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
            <ui-field label="Nombre del hogar" [error]="newErrors().name ?? null" hint="Ej: Familia Castillo Pérez">
              <input
                uiInput
                id="new-household-name"
                type="text"
                autocomplete="off"
                class="min-h-11"
                [value]="chosen.draft.name"
                (input)="editNew('name', $event)"
              />
            </ui-field>
            <ui-field label="Dirección" [error]="newErrors().address ?? null">
              <input
                uiInput
                id="new-household-address"
                type="text"
                autocomplete="off"
                class="min-h-11"
                [value]="chosen.draft.address"
                (input)="editNew('address', $event)"
              />
            </ui-field>
            <ui-field label="Teléfono de la casa" optional>
              <input
                uiInput
                id="new-household-phone"
                type="tel"
                autocomplete="off"
                placeholder="300-0000"
                class="min-h-11"
                [value]="chosen.draft.phone"
                (input)="editNew('phone', $event)"
              />
            </ui-field>
          </div>
        }
      </div>
    } @else {
      <div class="flex flex-col gap-3">
        <ui-field
          label="Buscar hogar"
          hint="Por nombre de la familia, de un acudiente o de un hermano."
          [error]="error()"
        >
          <input
            uiInput
            id="household-search"
            type="search"
            autocomplete="off"
            class="min-h-11"
            [value]="query()"
            (input)="onQuery($event)"
          />
        </ui-field>

        @if (searching()) {
          <p class="text-sm text-ink-muted" role="status">Buscando…</p>
        } @else if (term().length >= minSearch && results.hasValue()) {
          @if (options().length) {
            <ul class="flex flex-col divide-y divide-line rounded-box border border-line" data-testid="household-results">
              @for (option of options(); track option.id) {
                <li class="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div class="min-w-0 flex-[1_1_14rem]">
                    <p class="flex flex-wrap items-center gap-2 text-sm font-medium text-ink-strong">
                      {{ option.name }}
                      @if (option.addressNeedsReview) {
                        <span uiBadge size="sm" tone="warning">{{ reviewLabel }}</span>
                      }
                    </p>
                    <p class="text-xs text-ink-muted">{{ summary(option) }}</p>
                    @if (guardiansOf(option); as names) {
                      <p class="text-xs text-ink-muted">Acudientes: {{ names }}</p>
                    }
                  </div>
                  <button type="button" uiButton variant="secondary" class="min-h-11" [attr.aria-label]="'Elegir ' + option.name" (click)="choose(option)">
                    Elegir
                  </button>
                </li>
              }
            </ul>
          } @else {
            <p class="text-sm text-ink-muted" data-testid="household-no-results">Ningún hogar coincide con «{{ term() }}».</p>
          }
        } @else if (results.error()) {
          <p class="text-sm text-error" role="alert">No se pudo buscar hogares.</p>
        }

        <div>
          <button type="button" uiButton variant="secondary" class="min-h-11" (click)="startNew()">
            <ui-icon name="plus" />
            Crear hogar nuevo
          </button>
        </div>
      </div>
    }
  `,
})
export class HouseholdPicker {
  /** The surnames of the student, for the name suggested to a new household. */
  readonly fatherName = input('');
  readonly motherName = input('');
  /** What is wrong with the choice (BR .4), shown under the search. */
  readonly error = input<string | null>(null);
  /** Show the new household's missing fields once the user has tried to save. */
  readonly showIssues = input(false);
  /** The household chosen, or the draft of a new one. */
  readonly choice = model<HouseholdChoice | null>(null);

  protected readonly minSearch = MIN_SEARCH;
  protected readonly reviewLabel = REVIEW_ADDRESS_LABEL;
  protected readonly query = signal('');
  /** The search sent to the server, a moment after the last key. */
  protected readonly term = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly results = httpResource<HouseholdOption[]>(
    () => (this.term().length >= MIN_SEARCH ? { url: '/api/v1/households', params: { search: this.term() } } : undefined),
    { defaultValue: [] },
  );
  protected readonly options = computed(() => this.results.value() ?? []);
  protected readonly searching = computed(() => this.term().length >= MIN_SEARCH && this.results.isLoading());
  protected readonly newErrors = computed(() => {
    const chosen = this.choice();
    return chosen?.kind === 'new' && this.showIssues() ? newHouseholdIssues(chosen.draft) : {};
  });

  constructor() {
    // A debounce timer must not outlive the picker.
    effect((onCleanup) => onCleanup(() => clearTimeout(this.timer)));
  }

  protected onQuery(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.term.set(value.trim()), SEARCH_DELAY_MS);
  }

  protected summary(option: HouseholdOption): string {
    return optionSummary(option);
  }

  protected guardiansOf(option: HouseholdOption): string {
    return optionGuardians(option);
  }

  protected choose(household: HouseholdOption): void {
    this.choice.set({ kind: 'existing', household });
  }

  protected startNew(): void {
    const draft: NewHouseholdDraft = { ...EMPTY_NEW_HOUSEHOLD, name: suggestHouseholdName(this.fatherName(), this.motherName()) };
    this.choice.set({ kind: 'new', draft });
    queueMicrotask(() => document.getElementById('new-household-name')?.focus());
  }

  protected clear(): void {
    this.choice.set(null);
    queueMicrotask(() => document.getElementById('household-search')?.focus());
  }

  protected editNew(field: keyof NewHouseholdDraft, event: Event): void {
    const chosen = this.choice();
    if (chosen?.kind !== 'new') return;
    this.choice.set({ kind: 'new', draft: { ...chosen.draft, [field]: (event.target as HTMLInputElement).value } });
  }
}
