import { SchoolContext } from '#/shared';
import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { catchError, distinctUntilChanged, filter, map, of, switchMap } from 'rxjs';
import { BuyingFor } from '../buying-for.service';
import { CartService } from '../cart.service';
import { StoreApiService } from '../store-api.service';
import { StoreThemeService } from '../store-theme.service';
import { Alert, Badge, BreadcrumbItem, Breadcrumbs, Button, Chip, EmptyState, Icon, Toast, UiRowAction, UiRowActions } from '#/ui';
import { reopenDay } from '../store-format';
import { Storefront } from '../storefront.service';

@Component({
  selector: 'app-store-layout',
  imports: [
    Alert,
    Breadcrumbs,
    Badge,
    Button,
    Chip,
    EmptyState,
    RouterOutlet,
    RouterLink,
    Icon,
    UiRowActions,
  ],
  template: `
    <div class="layout-padding pb-10" [attr.data-store-brand]="info()?.useSchoolBranding === false ? 'off' : null">
      <ui-breadcrumbs class="mb-4" [items]="breadcrumbs()" />
      @if (showUnavailable()) {
        <!-- STO-001-S01 FR .3: the link of a store that is off, in draft or not the caller's. -->
        <lib-empty-state
          data-testid="store-unavailable"
          icon="store"
          color="neutral"
          title="Esta tienda no está disponible."
          description="Si crees que es un error, consulta con el colegio."
        />
      } @else {
        <div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex min-w-0 flex-1 items-center gap-3">
            @if (info()?.useSchoolBranding !== false && schoolLogoUrl()) {
              <img
                [src]="schoolLogoUrl()!"
                [alt]="schoolName() ?? 'Escuela'"
                class="h-12 w-12 shrink-0 rounded-lg border border-line bg-surface-0 object-contain"
                data-testid="store-logo"
              />
            } @else {
              <div
                class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-action-subtle text-primary"
                data-testid="store-icon"
              >
                <ui-icon [name]="info()?.useSchoolBranding === false ? 'store' : 'building-2'" class="text-2xl" />
              </div>
            }
            <div class="min-w-0">
              <h1 class="truncate text-xl sm:text-2xl font-semibold text-ink-strong">
                {{ storeName() ?? schoolName() ?? 'Tienda escolar' }}
              </h1>
              @if (info()?.description) {
                <p class="text-sm text-ink-muted" data-testid="store-description">{{ info()!.description }}</p>
              } @else {
                <p class="text-sm text-ink-muted">Tienda escolar</p>
              }
              @if (pickup() || info()?.classroomDeliveryEnabled || info()?.cardEnabled) {
                <p class="flex flex-wrap gap-x-4 text-sm text-ink-muted" data-testid="store-how">
                  @if (pickup(); as pickup) {
                    <span data-testid="store-pickup">{{ pickup }}</span>
                  }
                  @if (info()?.classroomDeliveryEnabled) {
                    <span data-testid="store-classroom">En su salón</span>
                  }
                  @if (info()?.cardEnabled) {
                    <span data-testid="store-card">Pago con tarjeta</span>
                  }
                </p>
              }
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 sm:shrink-0" data-testid="store-header">
            @if (canManage() || storefront.canOperate()) {
              <ui-row-actions [actions]="manageActions" triggerText="Más acciones" (action)="onMenuAction($event)" />
            }
            @if (storefront.canBuy()) {
              <a uiButton variant="secondary" routerLink="orders" class="max-sm:btn-sm flex-1 gap-1 sm:flex-none" data-testid="my-orders-link">
                <ui-icon name="receipt" class="text-lg" />
                Mis pedidos
              </a>
            }
            @if (!unavailable() && storefront.canBuy()) {
              <a uiButton variant="primary" routerLink="cart" class="max-sm:btn-sm flex-1 gap-1 sm:flex-none">
                <ui-icon name="shopping-cart" class="text-lg" />
                Carrito
                @if (cartCount() > 0) {
                  <span uiBadge>{{ cartCount() }}</span>
                }
              </a>
            }
          </div>
        </div>
        @if (!unavailable() && storefront.canBuy() && buyingFor.visible()) {
          <!-- STO-001-S08 FR .16: who the guardian is buying for; a single child has no choice. -->
          <div class="mb-6 flex flex-wrap items-center gap-2" data-testid="buying-for">
            @if (buyingFor.choices().length === 1) {
              <span class="text-sm font-medium text-ink-strong">Comprando para {{ buyingFor.choices()[0].label }}</span>
            } @else {
              <span class="text-sm font-medium text-ink-strong" id="buying-for-label">Comprando para:</span>
              <div role="radiogroup" aria-labelledby="buying-for-label" class="flex flex-wrap gap-2">
                @for (c of buyingFor.choices(); track c.id) {
                  <button
                    uiChip
                    radio
                    type="button"
                    [pressed]="buyingFor.choice() === c.id"
                    [attr.data-testid]="'buying-for-' + c.label"
                    (click)="buyingFor.choose(c.id)"
                  >
                    {{ c.label }}
                  </button>
                }
              </div>
            }
          </div>
        }
        @if (info()?.status === 'PAUSED') {
          <div uiAlert tone="warning" class="mb-6" data-testid="store-paused">
            <ui-icon name="hourglass" />
            <div>
              <p class="font-medium">
                @if (info()!.reopensAt) {
                  En pausa hasta el {{ reopenDay(info()!.reopensAt!) }}
                } @else {
                  En pausa
                }
              </p>
              @if (info()!.pauseMessage) {
                <p>{{ info()!.pauseMessage }}</p>
              }
            </div>
            @if (storefront.canBuy()) {
              @if (info()!.reopenSubscribed) {
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-medium" data-testid="reopen-subscribed">Te avisaremos cuando abra</span>
                  <button
                    uiButton
                    size="sm"
                    variant="ghost"
                    type="button"
                    data-testid="reopen-cancel"
                    [disabled]="subscribing()"
                    (click)="setReopenNotice(false)"
                  >
                    Cancelar aviso
                  </button>
                </div>
              } @else {
                <button
                  uiButton
                  size="sm"
                  variant="secondary"
                  type="button"
                  data-testid="reopen-subscribe"
                  [disabled]="subscribing()"
                  (click)="setReopenNotice(true)"
                >
                  <ui-icon name="bell" />
                  Avisarme cuando abra
                </button>
              }
            }
          </div>
        } @else if (info()?.status === 'DRAFT') {
          <div uiAlert tone="info" class="mb-6" data-testid="store-draft">
            <ui-icon name="info" />
            <span>Borrador · las familias aún no la ven</span>
          </div>
        }
        <router-outlet />
      }
    </div>
  `,
})
export default class StoreLayout {
  readonly breadcrumbs = computed<BreadcrumbItem[]>(() => {
    const school = this.schoolName();
    return [
      { label: 'Inicio', link: '/' },
      { label: 'Tiendas', link: '/store' },
      ...(school ? [{ label: school }] : []),
    ];
  });

  protected readonly manageActions: UiRowAction[] = [{ id: 'admin', label: 'Administrar tienda', icon: 'settings' }];
  protected onMenuAction(id: string) {
    if (id === 'admin') void this.router.navigate(['admin'], { relativeTo: this.route });
  }

  private readonly api = inject(StoreApiService);
  protected readonly storefront = inject(Storefront);
  protected readonly buyingFor = inject(BuyingFor);
  protected readonly info = this.storefront.info;
  protected readonly reopenDay = reopenDay;
  protected readonly storeName = computed(() => this.info()?.name ?? null);
  protected readonly pickup = computed(() => {
    const i = this.info();
    if (!i?.pickupEnabled) return null;
    if (!i.pickupLocation && !i.pickupHours) return 'Retiro en la escuela';
    return `Retiro en ${i.pickupLocation || 'la escuela'}${i.pickupHours ? ` · ${i.pickupHours}` : ''}`;
  });
  private readonly toast = inject(Toast);
  protected readonly subscribing = signal(false);

  /** STO-001-S07 BR .6: *Avisarme cuando abra* and *Cancelar aviso*. */
  protected setReopenNotice(subscribe: boolean): void {
    const schoolId = this.schoolContext.currentSchoolId();
    if (!schoolId) return;
    this.subscribing.set(true);
    const call = subscribe ? this.api.subscribeStoreReopen(schoolId) : this.api.unsubscribeStoreReopen(schoolId);
    call.subscribe({
      next: (r) => {
        this.subscribing.set(false);
        this.storefront.info.update((i) => (i ? { ...i, reopenSubscribed: r.subscribed } : i));
      },
      error: (e) => {
        this.subscribing.set(false);
        this.toast.showError(e?.error?.message ?? 'No pudimos guardar tu aviso.');
      },
    });
  }
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly schoolContext = inject(SchoolContext);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly cartService = inject(CartService);
  private readonly storeTheme = inject(StoreThemeService);

  constructor() {
    effect(() => {
      const pref = this.me.value()?.themePreference;
      if (pref) {
        this.storeTheme.applyTheme(pref);
      }
    });
    const paramRoute = this.route.parent ?? this.route;
    paramRoute.paramMap
      .pipe(
        map((pm) => pm.get('schoolSlug')),
        filter((s): s is string => !!s),
        distinctUntilChanged(),
        switchMap((slug) =>
          this.api.publicSchoolBySlug(slug).pipe(
            map((school) => {
              this.unavailable.set(false);
              this.storefront.info.set(school?.store ?? null);
              this.storefront.canOperate.set(!!school?.canOperate);
              this.storefront.canBuy.set(school?.canBuy !== false);
              return school;
            }),
            catchError(() => {
              this.unavailable.set(true);
              this.storefront.info.set(null);
              this.storefront.canOperate.set(false);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((school) => {
        if (school?.id && school.slug && school.currencyCode) {
          this.schoolContext.currentSchoolId.set(school.id);
          this.schoolContext.currentSchoolSlug.set(school.slug);
          this.schoolContext.currencyCode.set(school.currencyCode);
          this.schoolContext.currentSchoolName.set(school.name ?? null);
          this.schoolContext.currentSchoolLogoUrl.set(school.logoUrl ?? null);
          this.schoolName.set(school.name ?? null);
          this.schoolLogoUrl.set(school.logoUrl ?? null);
        } else {
          this.schoolContext.currentSchoolName.set(null);
          this.schoolContext.currentSchoolLogoUrl.set(null);
          this.schoolName.set(null);
          this.schoolLogoUrl.set(null);
        }
      });
  }

  /** The link doesn't resolve to a store this user may see (off, in draft, or another organization's). */
  protected readonly unavailable = signal(false);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /** Orders stay reachable whatever the store's status (BR-STO-001.2), so only the other pages give way. */
  protected readonly showUnavailable = computed(() => this.unavailable() && !/\/orders(\/|\?|$)/.test(this.url()));
  protected readonly schoolName = signal<string | null>(null);
  protected readonly schoolLogoUrl = signal<string | null>(null);

  protected readonly me = rxResource({
    stream: () => this.api.getMe().pipe(catchError(() => of(null))),
  });

  protected canManage = () => {
    const me = this.me.value();
    const roleName = me?.role?.name;
    const perms = me?.role?.permissions?.map((p: { descriptiveId: string }) => p.descriptiveId) ?? [];
    return perms.includes('MANAGE_STORE') || roleName === 'ADMIN' || roleName === 'ORG_ADMIN';
  };

  protected cartCount = () => this.cartService.itemCount();
}
