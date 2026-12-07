import { Badge, Button, Confirmation, Icon, Toast, UiField, UiInput } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, model, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { PaginatedResponse } from '../core/pagination-meta';
import { HouseholdPicker } from './household-picker';
import {
  guardiansAfter,
  HouseholdChoice,
  HouseholdDraft,
  LinkedGuardian,
  linkableGuardians,
  ProfileHousehold,
  REVIEW_ADDRESS_LABEL,
  siblingSubtitle,
} from './student-household';

/** A row of the parent directory (`GET /api/v1/parents`). */
interface ParentRow {
  id: string;
  name: string;
  relationship: string;
  email?: string;
  students: { id: string; name: string }[];
}

const SEARCH_DELAY_MS = 250;

/**
 * Section 4 of the student form, *Familia* (PPL-002 FR .9, BR .4). On create it is the household picker (search or
 * create). On edit it is the household card with the address and phone an admin edits for every sibling, the
 * siblings, and the linked guardians: *Desvincular* and *Vincular acudiente existente* act at once (they have
 * their own endpoints, like the photo), while the household's address and phone and a move to another household
 * go with *Guardar cambios*.
 */
@Component({
  selector: 'app-student-family-editor',
  imports: [Badge, Button, HouseholdPicker, Icon, RouterLink, UiField, UiInput],
  template: `
    <div class="flex flex-col gap-3">
      <h3 class="text-sm font-semibold text-ink-strong">Hogar</h3>
      @if (!studentId()) {
        <p class="text-sm text-ink-muted">
          La dirección y el teléfono de la casa son del hogar: los comparten todos los hermanos. Elige el hogar de la familia o crea uno nuevo.
        </p>
        <app-household-picker
          [(choice)]="choice"
          [fatherName]="fatherName()"
          [motherName]="motherName()"
          [error]="error()"
          [showIssues]="showIssues()"
        />
      } @else if (!household()) {
        <p class="text-sm text-ink-muted" data-testid="household-hidden">No tienes permiso para ver el hogar del estudiante.</p>
      } @else if (changing()) {
        <p class="text-sm text-ink-muted">
          El estudiante pasará a otro hogar al guardar. Las direcciones de ambos hogares no cambian.
        </p>
        <app-household-picker
          [(choice)]="choice"
          [fatherName]="fatherName()"
          [motherName]="motherName()"
          [error]="error()"
          [showIssues]="showIssues()"
        />
        <div>
          <button type="button" uiButton variant="ghost" class="min-h-11" (click)="cancelChange()">Mantener el hogar actual</button>
        </div>
      } @else if (household(); as saved) {
        <div class="flex flex-col gap-3 rounded-box bg-surface-2 p-3" data-testid="household-card">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-strong">
              <ui-icon name="house" class="text-ink-muted" />
              {{ saved.name }}
              @if (saved.addressNeedsReview) {
                <span uiBadge size="sm" tone="warning" data-testid="review-address">{{ reviewLabel }}</span>
              }
            </p>
            @if (canEditHousehold()) {
              <button type="button" uiButton variant="ghost" class="min-h-11" (click)="startChange()">Cambiar de hogar</button>
            }
          </div>
          @if (canEditHousehold()) {
            <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
              <ui-field
                label="Dirección"
                [hint]="addressHint()"
              >
                <input
                  uiInput
                  id="household-address"
                  type="text"
                  autocomplete="off"
                  class="min-h-11"
                  [value]="draft().address"
                  (input)="edit('address', $event)"
                />
              </ui-field>
              <ui-field label="Teléfono de la casa" optional>
                <input
                  uiInput
                  id="household-phone"
                  type="tel"
                  autocomplete="off"
                  placeholder="300-0000"
                  class="min-h-11"
                  [value]="draft().phone"
                  (input)="edit('phone', $event)"
                />
              </ui-field>
            </div>
            @if (saved.addressNeedsReview) {
              <p class="text-xs text-ink-muted">
                Los hermanos tenían direcciones distintas y se conservó la más reciente. Al guardar la dirección, se quita «{{ reviewLabel }}».
              </p>
            }
          } @else {
            <dl class="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt class="text-ink-muted">Dirección</dt>
                <dd class="text-ink" data-testid="household-address-readonly">{{ saved.address || '—' }}</dd>
              </div>
              <div>
                <dt class="text-ink-muted">Teléfono de la casa</dt>
                <dd class="text-ink">{{ saved.phone || '—' }}</dd>
              </div>
            </dl>
            <p class="text-xs text-ink-muted">Solo la administración cambia la dirección del hogar.</p>
          }
        </div>
        <div class="flex flex-col gap-1">
          <h4 class="text-sm font-semibold text-ink-strong">Hermanos</h4>
          <ul class="divide-y divide-line text-sm" data-testid="siblings">
            @for (sibling of saved.siblings; track sibling.id) {
              <li class="flex min-h-11 flex-wrap items-center justify-between gap-x-3 py-2">
                <a class="link link-hover text-ink" [routerLink]="['/students', sibling.id]">{{ sibling.name }}</a>
                <span class="text-ink-muted">{{ subtitle(sibling) }}</span>
              </li>
            } @empty {
              <li class="py-2 text-ink-muted">Sin hermanos registrados</li>
            }
          </ul>
        </div>
      }
    </div>

    <div class="flex flex-col gap-2 border-t border-line pt-4">
      <h3 class="text-sm font-semibold text-ink-strong">Acudientes vinculados</h3>
      @if (!studentId()) {
        <p class="text-sm text-ink-muted">Vincula a los acudientes cuando el estudiante esté creado.</p>
      } @else {
        @if (guardians().length) {
          <ul class="divide-y divide-line text-sm" data-testid="guardians">
            @for (guardian of guardians(); track guardian.id) {
              <li class="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                <span class="text-ink">{{ guardian.name }} <span class="text-ink-muted">· {{ guardian.relationship }}</span></span>
                @if (canManageGuardians()) {
                  <button
                    type="button"
                    uiButton
                    variant="ghost"
                    size="sm"
                    class="min-h-11"
                    [attr.aria-label]="'Desvincular a ' + guardian.name"
                    [disabled]="busy()"
                    (click)="unlink(guardian)"
                  >
                    Desvincular
                  </button>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="text-sm text-ink-muted">El estudiante no tiene acudientes vinculados.</p>
        }
        @if (canManageGuardians()) {
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              uiButton
              variant="secondary"
              class="min-h-11"
              aria-controls="link-guardian-panel"
              [attr.aria-expanded]="linking()"
              (click)="toggleLinking()"
            >
              Vincular acudiente existente
            </button>
            <a uiButton variant="secondary" class="min-h-11" routerLink="/parents" data-testid="new-guardian">Agregar acudiente nuevo</a>
          </div>
          @if (linking()) {
            <div id="link-guardian-panel" class="flex flex-col gap-3 rounded-box bg-surface-2 p-3" data-testid="link-guardian">
              <ui-field label="Buscar acudiente" hint="Por nombre, correo, teléfono o cédula.">
                <input uiInput id="guardian-search" type="search" autocomplete="off" class="min-h-11" [value]="query()" (input)="onQuery($event)" />
              </ui-field>
              @if (term().length >= 2) {
                @if (candidates().length) {
                  <ul class="flex flex-col divide-y divide-line" data-testid="guardian-results">
                    @for (parent of candidates(); track parent.id) {
                      <li class="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div class="min-w-0 flex-[1_1_12rem]">
                          <p class="text-sm font-medium text-ink-strong">{{ parent.name }}</p>
                          <p class="text-xs text-ink-muted">{{ parent.relationship }}{{ childrenOf(parent) }}</p>
                        </div>
                        <button
                          type="button"
                          uiButton
                          variant="secondary"
                          class="min-h-11"
                          [attr.aria-label]="'Vincular a ' + parent.name"
                          [disabled]="busy()"
                          (click)="link(parent)"
                        >
                          Vincular
                        </button>
                      </li>
                    }
                  </ul>
                } @else if (parents.hasValue()) {
                  <p class="text-sm text-ink-muted">Ningún acudiente coincide con «{{ term() }}».</p>
                }
              }
            </div>
          }
        }
      }
    </div>
  `,
})
export class StudentFamilyEditor {
  /** The student being edited; absent on create. */
  readonly studentId = input<string | undefined>(undefined);
  /** The household as saved; absent when the caller's row doesn't read it. */
  readonly household = input<ProfileHousehold | null | undefined>(null);
  /** Admins change the household's address and phone, and move the student to another household. */
  readonly canEditHousehold = input(false);
  /** Admins and staff with MANAGE_STUDENTS link and unlink guardians. */
  readonly canManageGuardians = input(false);
  readonly fatherName = input('');
  readonly motherName = input('');
  readonly error = input<string | null>(null);
  readonly showIssues = input(false);
  /** The address and phone as edited. */
  readonly draft = model.required<HouseholdDraft>();
  /** The household chosen on create, or the one the student moves to on edit. */
  readonly choice = model<HouseholdChoice | null>(null);
  /** The linked guardians; follows each link and unlink. */
  readonly guardians = model<LinkedGuardian[]>([]);

  private readonly http = inject(HttpClient);
  private readonly toasts = inject(Toast);
  private readonly confirmation = inject(Confirmation);

  protected readonly reviewLabel = REVIEW_ADDRESS_LABEL;
  protected readonly subtitle = siblingSubtitle;
  protected readonly changing = signal(false);
  protected readonly linking = signal(false);
  protected readonly busy = signal(false);
  protected readonly query = signal('');
  protected readonly term = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly addressHint = computed(() => {
    const siblings = this.household()?.siblings ?? [];
    return siblings.length ? `Cambia la dirección de ${siblings.length + 1} estudiantes: este y ${siblings.length === 1 ? 'su hermano' : 'sus hermanos'}.` : 'Es la dirección de la familia.';
  });

  protected readonly parents = httpResource<PaginatedResponse<ParentRow>>(() =>
    this.linking() && this.term().length >= 2 ? { url: '/api/v1/parents', params: { search: this.term(), pageSize: 8 } } : undefined,
  );
  protected readonly candidates = computed(() => linkableGuardians(this.parents.value()?.data ?? [], this.guardians()));

  constructor() {
    effect((onCleanup) => onCleanup(() => clearTimeout(this.timer)));
  }

  protected edit(field: keyof HouseholdDraft, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.draft.update((draft) => ({ ...draft, [field]: value }));
  }

  protected startChange(): void {
    this.changing.set(true);
  }

  protected cancelChange(): void {
    this.changing.set(false);
    this.choice.set(null);
  }

  protected toggleLinking(): void {
    this.linking.update((open) => !open);
    if (this.linking()) queueMicrotask(() => document.getElementById('guardian-search')?.focus());
  }

  protected onQuery(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.term.set(value.trim()), SEARCH_DELAY_MS);
  }

  protected childrenOf(parent: ParentRow): string {
    const names = parent.students.map((s) => s.name).join(', ');
    return names ? ` · Hijos: ${names}` : '';
  }

  /** *Vincular*: the guardian is linked at once; the answer is the student's guardians. */
  protected async link(parent: ParentRow): Promise<void> {
    await this.change(
      () => this.http.post<LinkedGuardian[]>(`/api/v1/students/${this.studentId()}/guardians/${parent.id}`, {}),
      `${parent.name} quedó vinculado`,
      'No se pudo vincular al acudiente.',
    );
    this.linking.set(false);
    this.query.set('');
    this.term.set('');
  }

  /** *Desvincular*: asks first; the guardian and their other children stay. */
  protected async unlink(guardian: LinkedGuardian): Promise<void> {
    const confirmed = await firstValueFrom(
      this.confirmation.confirm({
        title: 'Desvincular acudiente',
        message: `${guardian.name} dejará de ver a este estudiante. Podrás vincularlo otra vez.`,
        confirmText: 'Desvincular',
        cancelText: 'Cancelar',
        severity: 'warning',
      }),
    );
    if (!confirmed) return;
    await this.change(
      () => this.http.delete<LinkedGuardian[]>(`/api/v1/students/${this.studentId()}/guardians/${guardian.id}`),
      `${guardian.name} fue desvinculado`,
      'No se pudo desvincular al acudiente.',
    );
  }

  private async change(request: () => Observable<LinkedGuardian[]>, done: string, failed: string): Promise<void> {
    this.busy.set(true);
    try {
      const list = (await firstValueFrom(request())) ?? [];
      this.guardians.set(guardiansAfter(list));
      this.toasts.showSuccess(done);
    } catch (error: unknown) {
      this.toasts.showError((error as { error?: { message?: string } })?.error?.message || failed);
    } finally {
      this.busy.set(false);
    }
  }
}
