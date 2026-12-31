import { SchoolContext } from '#/shared';
import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, distinctUntilChanged, filter, map, of, switchMap } from 'rxjs';
import { isRefusal } from '../../communication/action-error';
import { apiErrorMessage, ShownError, shownError } from '../../core/api-error-message';
import { AreaT, I18n } from '../../core/i18n/i18n';
import { storeEs } from '../i18n/store.es';
import { STORE_TEXTS } from '../i18n/store.texts';
import { BuyingFor } from '../buying-for.service';
import { CartService } from '../cart.service';
import { StoreApiService } from '../store-api.service';
import { StoreThemeService } from '../store-theme.service';
import {
  Alert,
  Badge,
  BreadcrumbItem,
  Breadcrumbs,
  Button,
  Chip,
  EmptyState,
  Icon,
  Toast,
  UiRowAction,
  UiRowActions,
  Formats,
  UiTable,
  UiTableError,
} from '#/ui';
import { reopenDay, storePickupText } from '../store-format';
import { Storefront } from '../storefront.service';

type StoreKey = Parameters<AreaT<typeof storeEs>>[0];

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
    UiTable,
    UiTableError,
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
          [title]="t('layout.unavailableTitle')"
          [description]="t('layout.unavailableText')"
        />
      } @else {
        @if (loadFailure()) {
          <div uiCard class="mb-6" data-testid="store-load-error">
            <table uiTable>
              <tbody><tr uiTableError [columns]="1" [title]="loadError()" (retry)="retry()"></tr></tbody>
            </table>
          </div>
        }
        @if (!loadFailure() || onOrders()) {
        <div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex min-w-0 flex-1 items-center gap-3">
            @if (info()?.useSchoolBranding !== false && schoolLogoUrl()) {
              <img
                [src]="schoolLogoUrl()!"
                [alt]="schoolName() ?? t('layout.school')"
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
                {{ storeName() ?? schoolName() ?? t('layout.schoolStore') }}
              </h1>
              @if (info()?.description) {
                <p class="text-sm text-ink-muted" data-testid="store-description">{{ info()!.description }}</p>
              } @else {
                <p class="text-sm text-ink-muted">{{ t('layout.schoolStore') }}</p>
              }
              @if (pickup() || info()?.classroomDeliveryEnabled || info()?.cardEnabled) {
                <p class="flex flex-wrap gap-x-4 text-sm text-ink-muted" data-testid="store-how">
                  @if (pickup(); as pickup) {
                    <span data-testid="store-pickup">{{ pickup }}</span>
                  }
                  @if (info()?.classroomDeliveryEnabled) {
                    <span data-testid="store-classroom">{{ t('layout.classroom') }}</span>
                  }
                  @if (info()?.cardEnabled) {
                    <span data-testid="store-card">{{ t('layout.card') }}</span>
                  }
                </p>
              }
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 sm:shrink-0" data-testid="store-header">
            @if (canManage() || storefront.canOperate()) {
              <ui-row-actions [actions]="manageActions()" [triggerText]="t('layout.moreActions')" (action)="onMenuAction($event)" />
            }
            @if (storefront.canBuy()) {
              <a uiButton variant="secondary" routerLink="orders" class="max-sm:btn-sm flex-1 gap-1 sm:flex-none" data-testid="my-orders-link">
                <ui-icon name="receipt" class="text-lg" />
                {{ t('layout.myOrders') }}
              </a>
            }
            @if (!unavailable() && storefront.canBuy()) {
              <a uiButton variant="primary" routerLink="cart" class="max-sm:btn-sm flex-1 gap-1 sm:flex-none">
                <ui-icon name="shopping-cart" class="text-lg" />
                {{ t('layout.cart') }}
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
              <span class="text-sm font-medium text-ink-strong">{{ t('layout.buyingFor', { name: buyingFor.choices()[0].label }) }}</span>
            } @else {
              <span class="text-sm font-medium text-ink-strong" id="buying-for-label">{{ t('layout.buyingForChoose') }}</span>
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
                  {{ t('layout.pausedUntil', { date: reopenDay(info()!.reopensAt!) }) }}
                } @else {
                  {{ t('layout.paused') }}
                }
              </p>
              @if (info()!.pauseMessage) {
                <p>{{ info()!.pauseMessage }}</p>
              }
            </div>
            @if (storefront.canBuy()) {
              @if (info()!.reopenSubscribed) {
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-medium" data-testid="reopen-subscribed">{{ t('layout.willNotify') }}</span>
                  <button
                    uiButton
                    size="sm"
                    variant="ghost"
                    type="button"
                    data-testid="reopen-cancel"
                    [disabled]="subscribing()"
                    (click)="setReopenNotice(false)"
                  >
                    {{ t('layout.cancelNotice') }}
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
                  {{ t('layout.notifyMe') }}
                </button>
              }
            }
          </div>
        } @else if (info()?.status === 'DRAFT') {
          <div uiAlert tone="info" class="mb-6" data-testid="store-draft">
            <ui-icon name="info" />
            <span>{{ t('layout.draft') }}</span>
          </div>
        }
        <router-outlet />
        }
      }
    </div>
  `,
})
export default class StoreLayout {
  protected readonly formats = inject(Formats);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(STORE_TEXTS);
  readonly breadcrumbs = computed<BreadcrumbItem[]>(() => {
    const school = this.schoolName();
    return [
      { label: this.t('layout.home'), link: '/' },
      { label: this.t('layout.stores'), link: '/store' },
      ...(school ? [{ label: school }] : []),
    ];
  });

  protected readonly manageActions = computed<UiRowAction[]>(() => [
    { id: 'admin', label: this.t('layout.manage'), icon: 'settings' },
  ]);
  protected onMenuAction(id: string) {
    if (id === 'admin') void this.router.navigate(['admin'], { relativeTo: this.route });
  }

  private readonly api = inject(StoreApiService);
  protected readonly storefront = inject(Storefront);
  protected readonly buyingFor = inject(BuyingFor);
  protected readonly info = this.storefront.info;
  protected readonly reopenDay = (at: string | Date) => reopenDay(at, this.formats.language());
  protected readonly storeName = computed(() => this.info()?.name ?? null);
  protected readonly pickup = computed(() => storePickupText(this.info(), this.i18n.language()));
  private readonly toast = inject(Toast);
  protected readonly subscribing = signal(false);

  /** STO-001-S07 BR .6: *Avisarme cuando abra* and *Cancelar aviso*. */
  protected setReopenNotice(subscribe: boolean): void {
    const schoolId = this.schoolContext.currentSchoolId();
    if (!schoolId) return;
    this.subscribing.set(true);
    const language = this.i18n.language();
    const call = subscribe ? this.api.subscribeStoreReopen(schoolId) : this.api.unsubscribeStoreReopen(schoolId);
    call.subscribe({
      next: (r) => {
        this.subscribing.set(false);
        this.storefront.info.update((i) => (i ? { ...i, reopenSubscribed: r.subscribed } : i));
      },
      error: (e) => {
        this.subscribing.set(false);
        const failure: ShownError<StoreKey> = { key: 'layout.noticeFailed', apiText: apiErrorMessage(e, ''), language };
        this.toast.showError(shownError(failure, this.i18n, this.t));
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
    const slugs = paramRoute.paramMap.pipe(
      map((pm) => pm.get('schoolSlug')),
      filter((s): s is string => !!s),
      distinctUntilChanged(),
    );
    combineLatest([slugs, this.attempts])
      .pipe(
        switchMap(([slug]) =>
          this.api.publicSchoolBySlug(slug).pipe(
            map((school) => {
              this.loadFailure.set(null);
              this.unavailable.set(false);
              this.storefront.info.set(school?.store ?? null);
              this.storefront.canOperate.set(!!school?.canOperate);
              this.storefront.canBuy.set(school?.canBuy !== false);
              return school;
            }),
            catchError((error: unknown) => {
              // Refused or not found is "not available"; anything else failed and can be asked again.
              this.loadFailure.set(isRefusal(error) ? null : { error, language: this.i18n.language() });
              this.unavailable.set(isRefusal(error));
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

  private readonly attempts = new BehaviorSubject(0);
  protected retry(): void {
    this.attempts.next(this.attempts.value + 1);
  }
  protected readonly loadFailure = signal<{ error: unknown; language: string } | null>(null);
  protected readonly loadError = computed(() => {
    const failure = this.loadFailure();
    const ours = this.t('layout.loadFailed');
    return failure && failure.language === this.i18n.language() ? apiErrorMessage(failure.error, ours) : ours;
  });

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
  protected readonly onOrders = computed(() => /\/orders(\/|\?|$)/.test(this.url()));
  protected readonly showUnavailable = computed(() => this.unavailable() && !this.onOrders());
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
