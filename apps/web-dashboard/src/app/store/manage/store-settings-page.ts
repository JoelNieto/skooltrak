import {
  Alert,
  Badge,
  BadgeTone,
  Button,
  Card,
  CardBody,
  CardTitle,
  Confirmation,
  EmptyState,
  Icon,
  Modal,
  PageHeader,
  Toast,
  UiField,
  UiInput,
  UiToggle,
  Formats,
} from '#/ui';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import Auth from '../../auth/auth';
import type { StoreStatus } from '../../core/store';
import { StoreApiService, StoreSettingsView } from '../store-api.service';
import { reopenDay, STORE_STATUS_LABEL } from '../store-format';
import { PauseStoreDialog, PauseStoreResult } from './pause-store-dialog';
import { LinkState, StoreLinkField } from './store-link-field';
import { StoreManagersField } from './store-managers-field';
import { StoreOfficeTabs } from './store-office-tabs';

const STATUS_TONE: Record<StoreStatus, BadgeTone> = {
  OFF: 'neutral',
  DRAFT: 'warning',
  OPEN: 'success',
  PAUSED: 'info',
};

/**
 * Configuración of one store (STO-001-S02, FR .6 and .7): name and link, pickup and payment, the
 * status with *Abrir tienda* / *Pausar* / *Reanudar*, *Ver como familia* and *Apagar tienda*.
 */
@Component({
  selector: 'app-store-settings-page',
  imports: [
    Alert,
    Badge,
    Button,
    Card,
    CardBody,
    CardTitle,
    EmptyState,
    FormsModule,
    Icon,
    PageHeader,
    RouterLink,
    StoreLinkField,
    StoreManagersField,
    StoreOfficeTabs,
    UiField,
    UiInput,
    UiToggle,
  ],
  template: `
    <div class="layout-padding pb-10">
      <lib-page-header
        title="Configuración"
        [subtitle]="view()?.schoolName ?? ''"
        [breadcrumbs]="[
          { label: 'Inicio', link: '/' },
          { label: 'Tiendas', link: '/store/manage' },
          { label: 'Configuración' },
        ]"
      />
      @if (denied()) {
        <!-- STO-001-S03 BR .8 / FRD §7: a manager of another school. -->
        <lib-empty-state
          data-testid="store-denied"
          icon="store"
          color="neutral"
          title="No tienes acceso a esta tienda."
          description="Vuelve a Tiendas y elige uno de tus colegios."
        />
      } @else if (view(); as v) {
        <app-store-office-tabs [schoolId]="v.schoolId" current="configuracion" />
        <div class="grid gap-6 xl:grid-cols-2 xl:items-start">
          <section uiCard>
            <div uiCardBody class="gap-4">
              <h2 uiCardTitle>Estado</h2>
              <div class="flex flex-wrap items-center gap-3">
                <span uiBadge [tone]="tone(v.status)" data-testid="store-status">{{ statusText(v) }}</span>
                @if (v.status === 'PAUSED' && v.pauseMessage) {
                  <span class="text-sm text-ink-muted">{{ v.pauseMessage }}</span>
                }
              </div>
              @if (v.status === 'DRAFT' && v.missing.length) {
                <div uiAlert tone="warning" data-testid="open-missing">
                  <ui-icon name="circle-alert" />
                  <span>Falta: {{ v.missing.join(', ') }}</span>
                </div>
              }
              <div class="flex flex-wrap gap-2">
                @switch (v.status) {
                  @case ('DRAFT') {
                    <button
                      uiButton
                      variant="primary"
                      type="button"
                      [disabled]="busy() || v.missing.length > 0"
                      (click)="open()"
                    >
                      Abrir tienda
                    </button>
                  }
                  @case ('OPEN') {
                    <button uiButton variant="secondary" type="button" [disabled]="busy()" (click)="pause()">
                      Pausar
                    </button>
                  }
                  @case ('PAUSED') {
                    <button uiButton variant="primary" type="button" [disabled]="busy()" (click)="resume()">
                      Reanudar
                    </button>
                  }
                }
                @if (v.slug) {
                  <a uiButton variant="ghost" [routerLink]="['/store', v.slug]">Ver como familia</a>
                }
              </div>
            </div>
          </section>

          <section uiCard>
            <div uiCardBody class="gap-4">
              <h2 uiCardTitle>Nombre y enlace</h2>
              <ui-field label="Nombre de la tienda">
                <input uiInput data-testid="store-name" [ngModel]="name()" (ngModelChange)="name.set($event)" />
              </ui-field>
              <app-store-link-field [schoolId]="v.schoolId" [(slug)]="slug" [(state)]="linkState" />
              <ui-field label="Descripción corta" optional>
                <textarea
                  uiInput
                  rows="2"
                  maxlength="500"
                  [ngModel]="description()"
                  (ngModelChange)="description.set($event)"
                ></textarea>
              </ui-field>
            </div>
          </section>

          <section uiCard>
            <div uiCardBody class="gap-4">
              <h2 uiCardTitle>Entrega y pago</h2>
              <label class="flex items-center gap-3 text-sm text-ink-strong">
                <input
                  type="checkbox"
                  uiToggle
                  role="switch"
                  data-testid="pickup-enabled"
                  [checked]="pickupEnabled()"
                  (change)="pickupEnabled.set($any($event.target).checked)"
                />
                Retiro en la tienda
              </label>
              <label class="flex items-center gap-3 text-sm text-ink-strong">
                <input
                  type="checkbox"
                  uiToggle
                  role="switch"
                  data-testid="classroom-delivery-enabled"
                  [checked]="classroomDeliveryEnabled()"
                  (change)="classroomDeliveryEnabled.set($any($event.target).checked)"
                />
                Entrega en el salón
              </label>
              @if (pickupEnabled()) {
                <ui-field label="Lugar de retiro">
                  <input
                    uiInput
                    data-testid="pickup-location"
                    [ngModel]="pickupLocation()"
                    (ngModelChange)="pickupLocation.set($event)"
                  />
                </ui-field>
                <ui-field label="Horario de retiro">
                  <input
                    uiInput
                    data-testid="pickup-hours"
                    [ngModel]="pickupHours()"
                    (ngModelChange)="pickupHours.set($event)"
                  />
                </ui-field>
              }
              <label class="flex items-start gap-3 text-sm text-ink-strong">
                <input
                  type="checkbox"
                  uiToggle
                  role="switch"
                  data-testid="charge-to-account-enabled"
                  [checked]="chargeToAccountEnabled()"
                  (change)="chargeToAccountEnabled.set($any($event.target).checked)"
                />
                <span>
                  <span class="block">Cargar a la cuenta familiar</span>
                  <span class="block text-xs text-ink-muted">Las familias con cuenta en el colegio pagan después desde su estado de cuenta.</span>
                </span>
              </label>
              <label class="flex items-start gap-3 text-sm text-ink-strong">
                <input
                  type="checkbox"
                  uiToggle
                  role="switch"
                  data-testid="card-enabled"
                  [checked]="cardEnabled()"
                  (change)="cardEnabled.set($any($event.target).checked)"
                />
                <span>
                  <span class="block">Pagos con tarjeta</span>
                  <span class="block text-xs text-ink-muted">Pago en línea al hacer el pedido.</span>
                </span>
              </label>
              @if (!cardEnabled() && !chargeToAccountEnabled()) {
                <p class="text-sm text-ink-muted" data-testid="no-online-payment">
                  Sin tarjeta ni cuenta familiar, las familias pagarán al retirar.
                </p>
              }
            </div>
          </section>

          <section uiCard>
            <div uiCardBody class="gap-4">
              <h2 uiCardTitle>Encargados</h2>
              <app-store-managers-field [schoolId]="v.schoolId" [editable]="isAdmin()" />
              <label class="flex items-center gap-3 text-sm text-ink-strong">
                <input
                  type="checkbox"
                  uiToggle
                  role="switch"
                  data-testid="notify-managers"
                  [checked]="notifyManagers()"
                  (change)="notifyManagers.set($any($event.target).checked)"
                />
                Avisar a los encargados de cada pedido nuevo
              </label>
              <label class="flex items-center gap-3 text-sm text-ink-strong">
                <input
                  type="checkbox"
                  uiToggle
                  role="switch"
                  data-testid="use-school-branding"
                  [checked]="useSchoolBranding()"
                  (change)="useSchoolBranding.set($any($event.target).checked)"
                />
                Usar el logo y el color de la escuela
              </label>
            </div>
          </section>

          <div class="flex justify-end xl:col-span-2">
            <button
              uiButton
              variant="primary"
              type="button"
              [disabled]="!canSave()"
              [loading]="saving()"
              (click)="save()"
            >
              Guardar cambios
            </button>
          </div>

          @if (isAdmin()) {
            <section uiCard class="xl:col-span-2">
              <div uiCardBody class="gap-3">
                <h2 uiCardTitle>Apagar tienda</h2>
                <p class="text-sm text-ink-muted">
                  Las familias dejan de verla. Tus productos y pedidos se conservan por si la enciendes de nuevo.
                </p>
                <button uiButton variant="danger" type="button" class="self-start" (click)="turnOff()">
                  Apagar tienda
                </button>
              </div>
            </section>
          }
        </div>
      }
    </div>
  `,
})
export default class StoreSettingsPage {
  protected readonly formats = inject(Formats);
  readonly #api = inject(StoreApiService);
  readonly #router = inject(Router);
  readonly #toast = inject(Toast);
  readonly #modal = inject(Modal);
  readonly #confirmation = inject(Confirmation);
  readonly #auth = inject(Auth);

  readonly schoolId = input.required<string>();

  protected readonly view = signal<StoreSettingsView | null>(null);
  protected readonly busy = signal(false);
  protected readonly saving = signal(false);

  protected readonly name = signal('');
  protected readonly slug = signal('');
  protected readonly linkState = signal<LinkState>('idle');
  protected readonly description = signal('');
  protected readonly pickupLocation = signal('');
  protected readonly pickupHours = signal('');
  protected readonly pickupEnabled = signal(true);
  protected readonly classroomDeliveryEnabled = signal(false);
  protected readonly cardEnabled = signal(true);
  protected readonly chargeToAccountEnabled = signal(false);
  protected readonly notifyManagers = signal(true);
  protected readonly useSchoolBranding = signal(true);

  /** Only the administration chooses the managers and turns the store off (BR-STO-001.1, .8). */
  protected readonly isAdmin = computed(() => this.#auth.hasPermission('MANAGE_STORE'));

  protected readonly loaded = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });

  /** A 403 from the server: the school isn't one the caller manages (BR-STO-001.8). */
  protected readonly denied = computed(() => (this.loaded.error() as { status?: number } | undefined)?.status === 403);

  protected readonly dirty = computed(() => {
    const v = this.view();
    if (!v) return false;
    return (
      this.name().trim() !== v.name ||
      this.slug().trim() !== (v.slug ?? '') ||
      this.description().trim() !== (v.description ?? '') ||
      this.pickupLocation().trim() !== (v.pickupLocation ?? '') ||
      this.pickupHours().trim() !== (v.pickupHours ?? '') ||
      this.pickupEnabled() !== v.pickupEnabled ||
      this.classroomDeliveryEnabled() !== v.classroomDeliveryEnabled ||
      this.cardEnabled() !== (v.cardEnabled ?? true) ||
      this.chargeToAccountEnabled() !== (v.chargeToAccountEnabled ?? false) ||
      this.notifyManagers() !== v.notifyManagers ||
      this.useSchoolBranding() !== v.useSchoolBranding
    );
  });

  protected readonly canSave = computed(() => {
    if (!this.dirty() || this.saving() || !this.name().trim()) return false;
    const typed = this.slug().trim();
    return !typed || this.linkState() === 'available';
  });

  constructor() {
    effect(() => {
      const v = this.loaded.hasValue() ? this.loaded.value() : null;
      if (!v || this.view()) return;
      if (v.status === 'OFF') {
        void this.#router.navigate(['/store/manage', v.schoolId], { replaceUrl: true });
        return;
      }
      this.apply(v);
    });
  }

  protected tone(status: StoreStatus): BadgeTone {
    return STATUS_TONE[status];
  }

  protected statusText(v: StoreSettingsView): string {
    const label = STORE_STATUS_LABEL[v.status];
    return v.status === 'PAUSED' && v.reopensAt ? `${label} · hasta ${reopenDay(v.reopensAt, this.formats.language())}` : label;
  }

  protected save(): void {
    this.saving.set(true);
    const slug = this.slug().trim();
    this.#api
      .updateStoreSettings(this.schoolId(), {
        name: this.name().trim(),
        description: this.description(),
        pickupLocation: this.pickupLocation(),
        pickupHours: this.pickupHours(),
        pickupEnabled: this.pickupEnabled(),
        classroomDeliveryEnabled: this.classroomDeliveryEnabled(),
        cardEnabled: this.cardEnabled(),
        chargeToAccountEnabled: this.chargeToAccountEnabled(),
        notifyManagers: this.notifyManagers(),
        useSchoolBranding: this.useSchoolBranding(),
        ...(slug ? { slug } : {}),
      })
      .subscribe({
        next: (view) => {
          this.apply(view);
          this.saving.set(false);
          this.#toast.showSuccess('Cambios guardados.');
        },
        error: (e) => {
          this.saving.set(false);
          this.#toast.showError(e?.error?.message ?? 'No pudimos guardar.');
        },
      });
  }

  protected open(): void {
    this.change('OPEN', {}, 'La tienda está abierta.');
  }

  protected resume(): void {
    this.change('OPEN', {}, 'La tienda se reanudó.');
  }

  protected pause(): void {
    const ref = this.#modal.open<PauseStoreResult | undefined, PauseStoreDialog>(PauseStoreDialog, {
      title: 'Pausar tienda',
      size: 'small',
    });
    ref.closed.subscribe((result) => {
      if (result) this.change('PAUSED', result, 'La tienda está en pausa.');
    });
  }

  protected turnOff(): void {
    const v = this.view();
    if (!v) return;
    this.#confirmation
      .confirm({
        title: `¿Apagar la tienda de ${v.schoolName}?`,
        message:
          'Las familias dejarán de verla en la web y en la app. Los pedidos abiertos siguen en el back office para entregarlos.',
        cancelText: 'Cancelar',
        confirmText: 'Apagar tienda',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.#api.setStoreEnabled(v.schoolId, false).subscribe({
          next: () => {
            this.#toast.showSuccess(`Tienda de ${v.schoolName} apagada.`);
            void this.#router.navigate(['/store/manage']);
          },
          error: () => this.#toast.showError('No pudimos apagar la tienda.'),
        });
      });
  }

  private change(status: StoreStatus, extra: PauseStoreResult | Record<string, never>, success: string): void {
    this.busy.set(true);
    this.#api.changeStoreStatus(this.schoolId(), status, extra).subscribe({
      next: () => {
        this.#api.storeSettings(this.schoolId()).subscribe({
          next: (view) => {
            this.view.update((cur) => (cur ? { ...cur, ...pickStatus(view) } : view));
            this.busy.set(false);
            this.#toast.showSuccess(success);
          },
          error: () => this.busy.set(false),
        });
      },
      error: (e) => {
        this.busy.set(false);
        this.#toast.showError(e?.error?.message ?? 'No pudimos cambiar el estado.');
      },
    });
  }

  private apply(v: StoreSettingsView): void {
    this.view.set(v);
    this.name.set(v.name);
    this.slug.set(v.slug ?? '');
    this.description.set(v.description ?? '');
    this.pickupLocation.set(v.pickupLocation ?? '');
    this.pickupHours.set(v.pickupHours ?? '');
    this.pickupEnabled.set(v.pickupEnabled);
    this.classroomDeliveryEnabled.set(v.classroomDeliveryEnabled);
    this.cardEnabled.set(v.cardEnabled ?? true);
    this.chargeToAccountEnabled.set(v.chargeToAccountEnabled ?? false);
    this.notifyManagers.set(v.notifyManagers);
    this.useSchoolBranding.set(v.useSchoolBranding);
  }
}

/** The status part of a settings view, so a status change doesn't overwrite what is being typed. */
function pickStatus(
  v: StoreSettingsView,
): Pick<StoreSettingsView, 'status' | 'pauseMessage' | 'reopensAt' | 'openedAt' | 'missing'> {
  return {
    status: v.status,
    pauseMessage: v.pauseMessage,
    reopensAt: v.reopensAt,
    openedAt: v.openedAt,
    missing: v.missing,
  };
}
