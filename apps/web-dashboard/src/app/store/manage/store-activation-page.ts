import { Alert, Button, Card, CardBody, Icon, PageHeader, Toast, UiField, UiInput, UiToggle } from '#/ui';
import { STORE_TEMPLATE, STORE_TEMPLATE_PRODUCT_COUNT } from '#/shared';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import Auth from '../../auth/auth';
import { StoreApiService, StoreSettingsPatch, StoreSettingsView } from '../store-api.service';
import { templateToast } from '../store-format';
import { LinkState, StoreLinkField } from './store-link-field';
import { StoreManagersField } from './store-managers-field';

/**
 * The activation assistant (STO-001-S02, FR .5): *Nombre y enlace*, *Entrega y pago*, *Encargados* (S03) and
 * *Productos y apertura*. Each *Siguiente* saves what the step asked, so leaving halfway loses nothing.
 * The progress dots follow `onboarding/setup-wizard.ts`.
 */
@Component({
  selector: 'app-store-activation-page',
  imports: [
    Alert,
    Button,
    Card,
    CardBody,
    FormsModule,
    Icon,
    PageHeader,
    RouterLink,
    StoreLinkField,
    StoreManagersField,
    UiField,
    UiInput,
    UiToggle,
  ],
  template: `
    <div class="layout-padding pb-10">
      <lib-page-header
        title="Activar tienda"
        [subtitle]="view()?.schoolName ?? ''"
        [breadcrumbs]="[
          { label: 'Inicio', link: '/' },
          { label: 'Tiendas', link: '/store/manage' },
          { label: 'Activar tienda' },
        ]"
      />
      @if (view(); as v) {
        <div class="mx-auto max-w-xl">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="text-lg font-semibold text-ink-strong" data-testid="step-title">{{ titles[step() - 1] }}</h2>
            <div class="flex items-center gap-3">
              <span class="text-sm text-ink-muted">Paso {{ step() }} de {{ titles.length }}</span>
              <div class="flex gap-2" aria-hidden="true">
                @for (n of steps; track n) {
                  <div
                    class="h-2.5 w-2.5 rounded-full transition-colors duration-300"
                    [class.bg-primary]="n <= step()"
                    [class.bg-surface-2]="n > step()"
                  ></div>
                }
              </div>
            </div>
          </div>
          <div uiCard>
            <div uiCardBody class="gap-4">
              @switch (step()) {
                @case (1) {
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
                }
                @case (2) {
                  <p class="text-sm text-ink-muted">
                    Elige cómo reciben las familias sus pedidos: en la tienda, en el salón de cada hijo, o las dos. Si hay retiro, dinos dónde y a qué hora.
                  </p>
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
                    <div uiAlert tone="info" data-testid="no-online-payment">
                      <ui-icon name="info" />
                      <span>Sin tarjeta ni cuenta familiar, las familias pagarán al retirar.</span>
                    </div>
                  }
                }
                @case (3) {
                  <p class="text-sm text-ink-muted">
                    Elige quién maneja esta tienda: personal de la escuela y docentes. Verán la tienda en su menú, con
                    los pedidos nuevos. La administración siempre puede manejarla.
                  </p>
                  <app-store-managers-field [schoolId]="v.schoolId" [editable]="true" />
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
                }
                @case (4) {
                  <p class="text-sm text-ink-muted">
                    Tu tienda empieza vacía. Agrega productos desde su administración y ábrela cuando esté lista.
                  </p>
                  <a uiButton variant="secondary" class="self-start" [routerLink]="['/store/manage', v.schoolId, 'productos']">
                    Agregar productos
                  </a>
                  @if (isAdmin()) {
                    <div
                      class="flex flex-col gap-2 rounded-lg border border-line-strong bg-surface-2/50 p-4"
                      data-testid="template-card"
                    >
                      <div class="flex flex-col gap-2">
                        <h3 class="font-medium text-ink-strong">Empieza con la plantilla de uniformes y útiles</h3>
                        <p class="text-sm text-ink-muted">
                          Crea {{ templateCount }} productos: {{ templateNames }}. Quedan ocultos y sin precio, para
                          que solo agregues precios, inventario y fotos.
                        </p>
                        <button
                          uiButton
                          variant="secondary"
                          type="button"
                          class="self-start"
                          data-testid="use-template"
                          [disabled]="applyingTemplate()"
                          [loading]="applyingTemplate()"
                          (click)="useTemplate()"
                        >
                          Usar la plantilla
                        </button>
                      </div>
                    </div>
                  }
                  @if (v.missing.length) {
                    <div uiAlert tone="warning" data-testid="open-missing">
                      <ui-icon name="circle-alert" />
                      <span>Falta: {{ v.missing.join(', ') }}</span>
                    </div>
                  }
                }
              }
            </div>
          </div>
          <div class="mt-4 flex items-center justify-between">
            <div>
              @if (step() > 1) {
                <button uiButton variant="ghost" type="button" (click)="back()">
                  <ui-icon name="arrow-left" class="text-xl" />
                  Anterior
                </button>
              }
            </div>
            <div class="flex items-center gap-2">
              @if (step() < titles.length) {
                <button
                  uiButton
                  variant="primary"
                  type="button"
                  [disabled]="!canNext()"
                  [loading]="saving()"
                  (click)="next()"
                >
                  Siguiente
                </button>
              } @else {
                <button uiButton variant="secondary" type="button" [disabled]="saving()" (click)="saveDraft()">
                  Guardar como borrador
                </button>
                <button
                  uiButton
                  variant="primary"
                  type="button"
                  [disabled]="saving() || v.missing.length > 0"
                  (click)="openNow()"
                >
                  Abrir ahora
                </button>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export default class StoreActivationPage {
  readonly #api = inject(StoreApiService);
  readonly #router = inject(Router);
  readonly #auth = inject(Auth);
  readonly #toast = inject(Toast);

  readonly schoolId = input.required<string>();

  protected readonly titles = ['Nombre y enlace', 'Entrega y pago', 'Encargados', 'Productos y apertura'];
  protected readonly steps = [1, 2, 3, 4];
  protected readonly step = signal(1);
  protected readonly saving = signal(false);
  protected readonly applyingTemplate = signal(false);

  /** Only the administration uses the template (FR .14). */
  protected readonly isAdmin = computed(() => this.#auth.hasPermission('MANAGE_STORE'));
  protected readonly templateCount = STORE_TEMPLATE_PRODUCT_COUNT;
  protected readonly templateNames = STORE_TEMPLATE.flatMap((c) => c.products.map((p) => p.name)).join(', ');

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

  /** The settings as last saved: the assistant opens with them and each *Siguiente* replaces them. */
  protected readonly view = signal<StoreSettingsView | null>(null);

  protected readonly canNext = computed(() => {
    if (this.step() !== 1) return true;
    if (!this.name().trim()) return false;
    const typed = this.slug().trim();
    // A link that is empty is allowed (the store can be a draft without one); a typed one must be free.
    return !typed || this.linkState() === 'available';
  });

  protected readonly loaded = rxResource({
    params: () => ({ id: this.schoolId() }),
    stream: ({ params }) => this.#api.storeSettings(params.id),
  });

  constructor() {
    effect(() => {
      const v = this.loaded.hasValue() ? this.loaded.value() : null;
      if (!v || this.view()) return;
      if (v.status === 'OFF') {
        // Nothing to assist: the store is off.
        void this.#router.navigate(['/store/manage', v.schoolId], { replaceUrl: true });
        return;
      }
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
    });
  }

  protected back(): void {
    this.step.update((n) => Math.max(1, n - 1));
  }

  protected next(): void {
    this.save(this.patchFor(this.step()), () => this.step.update((n) => n + 1));
  }

  /** FR .14: adds the starter products, then reloads the settings so *Falta: …* stays right. */
  protected useTemplate(): void {
    this.applyingTemplate.set(true);
    this.#api.applyStoreTemplate(this.schoolId()).subscribe({
      next: (result) => {
        this.#toast.showSuccess(templateToast(result));
        this.#api.storeSettings(this.schoolId()).subscribe({
          next: (view) => {
            this.view.set(view);
            this.applyingTemplate.set(false);
          },
          error: () => this.applyingTemplate.set(false),
        });
      },
      error: (e) => {
        this.applyingTemplate.set(false);
        this.#toast.showError(e?.error?.message ?? 'No pudimos agregar la plantilla.');
      },
    });
  }

  protected saveDraft(): void {
    this.#toast.showSuccess('Guardada como borrador.');
    void this.#router.navigate(['/store/manage']);
  }

  protected openNow(): void {
    this.saving.set(true);
    this.#api.changeStoreStatus(this.schoolId(), 'OPEN').subscribe({
      next: () => {
        this.#toast.showSuccess('La tienda está abierta.');
        void this.#router.navigate(['/store/manage', this.schoolId(), 'configuracion']);
      },
      error: (e) => {
        this.saving.set(false);
        this.#toast.showError(e?.error?.message ?? 'No pudimos abrir la tienda.');
      },
    });
  }

  private patchFor(step: number): StoreSettingsPatch {
    if (step === 1) {
      const slug = this.slug().trim();
      return {
        name: this.name().trim(),
        description: this.description(),
        useSchoolBranding: this.useSchoolBranding(),
        ...(slug ? { slug } : {}),
      };
    }
    if (step === 3) return { notifyManagers: this.notifyManagers() };
    return {
      pickupLocation: this.pickupLocation(),
      pickupHours: this.pickupHours(),
      pickupEnabled: this.pickupEnabled(),
      classroomDeliveryEnabled: this.classroomDeliveryEnabled(),
      cardEnabled: this.cardEnabled(),
      chargeToAccountEnabled: this.chargeToAccountEnabled(),
    };
  }

  private save(patch: StoreSettingsPatch, then: () => void): void {
    this.saving.set(true);
    this.#api.updateStoreSettings(this.schoolId(), patch).subscribe({
      next: (view) => {
        this.view.set(view);
        this.saving.set(false);
        then();
      },
      error: (e) => {
        this.saving.set(false);
        this.#toast.showError(e?.error?.message ?? 'No pudimos guardar.');
      },
    });
  }
}
