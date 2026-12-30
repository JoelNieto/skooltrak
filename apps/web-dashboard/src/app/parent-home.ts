import {
  Alert,
  Badge,
  BadgeTone,
  Button,
  Card,
  CardBody,
  ChartPlaceholder,
  EmptyState,
  Icon,
  PageHeader,
  Spinner,
  StatCard,
  TimeAgoPipe,
  UiIconName,
  Formats,
} from '#/ui';
import {
  accountStatusOf,
  assignmentTypeOf,
  attendanceKpi,
  averageKpi,
  balanceKpi,
  GRADE_BAND_TONES,
  HomeWorkItem,
  ParentAccountResponse,
  ParentAlertKind,
  ParentChildHomeResponse,
  ParentChildrenResponse,
  ParentChildSummary,
  pendingKpi,
  workDueLabel,
  workStatusOf,
} from '@/shared';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LinkedChild, ParentContext } from './parent/parent-context.service';
import { FAMILY_TEXTS } from './parent/i18n/family.texts';
import { RecentChannelPosts } from './communication/recent-channel-posts';
import { oneDecimal } from './core/formatting';
import { I18n } from './core/i18n/i18n';
import { keptValue, loaded } from './core/loaded';

type ParentChild = ParentChildSummary;
type ParentChildren = ParentChildrenResponse;
type AlertKind = ParentAlertKind;
type ParentChildHome = ParentChildHomeResponse;
type WorkItem = HomeWorkItem;
type ParentAccount = ParentAccountResponse;

const ALERT_ICONS: Record<AlertKind, UiIconName> = {
  ABSENCE: 'calendar-x',
  OVERDUE_WORK: 'clipboard-x',
  BELOW_PASS: 'trending-down',
  CHARGE_OVERDUE: 'banknote',
  CHARGE_DUE_SOON: 'banknote',
  LATE: 'clock',
};


@Component({
  selector: 'app-parent-home',
  imports: [
    Alert,
    Badge,
    Button,
    Spinner,
    Card,
    CardBody,
    ChartPlaceholder,
    RouterLink,
    PageHeader,
    StatCard,
    EmptyState,
    RecentChannelPosts,
    TimeAgoPipe,
    Icon,
  ],
  template: `
    <lib-page-header
      [title]="greeting()"
      [subtitle]="t('home.subtitle')"
      [actionLabel]="t('home.writeToTeacher')"
      actionIcon="square-pen"
      (action)="writeToTeacher()"
    />

    @if (childrenRes.isLoading()) {
      <div class="flex justify-center py-8"><span uiSpinner></span></div>
    } @else if (childrenRes.error()) {
      <div uiAlert tone="danger" role="alert">
        <span>{{ t('home.childrenFailed') }}</span>
        <button uiButton variant="ghost" size="sm" type="button" (click)="childrenRes.reload()">{{ t('retry') }}</button>
      </div>
    } @else if (children().length === 0) {
      <div uiCard>
        <div uiCardBody>
          <lib-empty-state
            [title]="t('home.noChildren')"
            [description]="t('home.noChildrenText')"
            icon="users"
            [actionLabel]="t('home.linkChild')"
            (action)="linkChild()"
          />
        </div>
      </div>
    } @else {
      <div role="group" [attr.aria-label]="t('chooseChild')" class="flex flex-wrap gap-3">
        @for (child of children(); track child.studentId) {
          <button
            type="button"
            class="flex min-h-14 cursor-pointer items-center gap-3 rounded-box border-2 bg-surface-1 py-2 pl-2 pr-4 text-left"
            [class]="child.studentId === selectedId() ? 'border-primary' : 'border-line hover:border-line-strong'"
            [attr.aria-pressed]="child.studentId === selectedId()"
            (click)="select(child)"
          >
            <span
              class="flex size-10 shrink-0 items-center justify-center rounded-full font-semibold"
              [class]="child.studentId === selectedId() ? 'bg-primary text-primary-content' : 'bg-surface-2 text-ink'"
              aria-hidden="true"
              >{{ initials(child.name) }}</span
            >
            <span class="flex flex-col">
              <span class="font-semibold text-ink-strong">{{ child.name }}</span>
              <span class="text-xs text-ink-muted"
                >{{ child.classGroup?.name ?? t('home.noGroup') }} · {{ child.school.name }}</span
              >
            </span>
            @if (child.alertCount > 0) {
              <span uiBadge tone="danger" size="sm">{{
                child.alertCount === 1 ? t('home.oneAlert') : t('home.manyAlerts', { count: child.alertCount })
              }}</span>
            }
          </button>
        }
      </div>

      <section uiCard bleed class="mt-6" aria-labelledby="alerts-title">
        <div uiCardBody>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="alerts-title" class="text-base font-semibold text-ink-strong">
              {{ attentionTitle() }}
            </h2>
            <a routerLink="/parent/progress" class="link link-primary text-sm" (click)="rememberSelection()"
              >{{ t('home.viewProgress') }}</a
            >
          </div>
          @if (loadingChild()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (home.error()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>{{ t('home.childFailed') }}</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="home.reload()">{{ t('retry') }}</button>
            </div>
          } @else if (alerts().length === 0) {
            <lib-empty-state
              [title]="t('home.allClear')"
              [description]="t('home.allClearText')"
              icon="circle-check-big"
              color="success"
            />
          } @else {
            <ul class="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              @for (alert of alerts(); track alert.kind + alert.title) {
                <li class="flex gap-3 rounded-field border border-line p-3.5">
                  <ui-icon
                    [name]="alertIcon(alert.kind)"
                    class="flex size-9 shrink-0 items-center justify-center rounded-field"
                    [class]="alert.tone === 'danger' ? 'bg-error/15 text-error' : 'bg-warning/15 text-warning'"
                  />
                  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <strong class="text-ink-strong">{{ alert.title }}</strong>
                    <span class="text-sm text-ink-muted">{{ alert.detail }}</span>
                    <a
                      [routerLink]="alert.action.link"
                      class="link link-primary mt-1 text-sm font-medium"
                      (click)="rememberSelection()"
                      >{{ alert.action.label }}</a
                    >
                  </div>
                </li>
              }
            </ul>
          }
        </div>
      </section>

      <div class="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <lib-stat-card
          [label]="t('home.periodAverage')"
          [value]="averageValue()"
          [helper]="averageHelper()"
          icon="star"
          color="primary"
        />
        <lib-stat-card
          [label]="t('home.attendance')"
          [value]="attendanceValue()"
          [helper]="attendanceHelper()"
          icon="user-check"
          color="success"
        />
        <lib-stat-card
          [label]="t('home.workDue')"
          [value]="pendingValue()"
          [helper]="pendingHelper()"
          icon="clipboard-list"
          color="warning"
        />
        @if (childData()?.kpis?.balance !== null) {
          <lib-stat-card [label]="t('home.balance')" [value]="balanceValue()" [helper]="balanceHelper()" icon="wallet" color="info" />
        }
      </div>

      @if (childData(); as child) {
        <div class="mt-6 flex flex-wrap gap-6">
          <section uiCard bleed class="min-w-0 flex-[999_1_560px]" aria-labelledby="work-title">
            <div uiCardBody>
              <div class="flex items-center justify-between gap-3">
                <h2 id="work-title" class="min-w-0 text-base font-semibold text-ink-strong">
                  {{ t('home.upcoming') }}
                </h2>
                <a
                  routerLink="/parent/progress"
                  class="link link-primary shrink-0 text-sm"
                  (click)="rememberSelection()"
                  >{{ t('home.viewProgress') }}</a
                >
              </div>
              @if (child.work.length === 0) {
                <lib-empty-state
                  [title]="t('home.nothingSoon')"
                  [description]="t('home.nothingSoonText')"
                  icon="clipboard-list"
                />
              } @else {
                <ul class="mt-1 flex flex-col">
                  @for (item of child.work; track item.assignmentId) {
                    <li
                      class="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-2.5 first:border-t-0"
                    >
                      <div class="min-w-56 flex-[1_1_240px]">
                        <p class="flex flex-wrap items-center gap-2">
                          <span uiBadge [tone]="typeOf(item).tone" size="sm">{{ typeOf(item).label }}</span>
                          <span class="font-medium text-ink-strong">{{ item.title }}</span>
                        </p>
                        <p class="mt-0.5 text-xs text-ink-muted">{{ item.course.name }} · {{ dueLabel(item) }}</p>
                      </div>
                      <span uiBadge [tone]="statusOf(item).tone">{{ statusOf(item).label }}</span>
                    </li>
                  }
                </ul>
              }
            </div>
          </section>

          <section uiCard bleed class="min-w-0 flex-[1_1_340px]" aria-labelledby="grades-title">
            <div uiCardBody>
              <h2 id="grades-title" class="text-base font-semibold text-ink-strong">{{ t('home.recentGrades') }}</h2>
              @if (child.recentGrades.length === 0) {
                <lib-empty-state
                  [title]="t('home.noGrades')"
                  [description]="t('home.noGradesText')"
                  icon="star"
                />
              } @else {
                <ul class="mt-1 flex flex-col">
                  @for (g of child.recentGrades; track g.id) {
                    <li class="flex min-h-11 items-center gap-3 border-t border-line py-2 first:border-t-0">
                      <span class="min-w-0 flex-1">
                        <span class="block font-medium text-ink-strong">{{ g.course.name }}</span>
                        <span class="block text-xs text-ink-muted">{{ g.title }} · {{ gradeDate(g.date) }}</span>
                      </span>
                      <span uiBadge [tone]="g.band ? bandBadge[g.band] : 'neutral'">{{ gradeText(g.score) }}</span>
                    </li>
                  }
                </ul>
              }
            </div>
          </section>
        </div>

        <div class="mt-6 flex flex-wrap gap-6">
          <section uiCard class="min-w-0 flex-[999_1_560px]" aria-labelledby="attendance-title">
            <div uiCardBody>
              <h2 id="attendance-title" class="text-base font-semibold text-ink-strong">
                {{ t('home.attendanceIn', { month: currentMonth() }) }}
              </h2>
              <ui-chart-placeholder
                class="mt-2"
                [kind]="t('home.heatMap')"
                [description]="t('home.heatMapText')"
                source="attendance_records"
              />
            </div>
          </section>

          @if (child.kpis.balance !== null) {
            <section uiCard class="min-w-0 flex-[1_1_340px]" aria-labelledby="account-title">
              <div uiCardBody>
                <div class="flex items-center justify-between">
                  <h2 id="account-title" class="text-base font-semibold text-ink-strong">{{ t('home.accountStatement') }}</h2>
                  @if (accountData(); as acc) {
                    <span uiBadge [tone]="accountStatus(acc).tone">{{ accountStatus(acc).label }}</span>
                  }
                </div>
                @if (account.isLoading()) {
                  <div class="flex justify-center py-6"><span uiSpinner></span></div>
                } @else if (account.error()) {
                  <div uiAlert tone="danger" role="alert" class="mt-2">
                    <span>{{ t('home.accountFailed') }}</span>
                    <button uiButton variant="ghost" size="sm" type="button" (click)="account.reload()">
                      {{ t('retry') }}
                    </button>
                  </div>
                } @else if (accountData(); as acc) {
                  <dl class="mt-1 flex flex-col">
                    <div class="flex min-h-11 items-center justify-between gap-3 border-b border-line py-2">
                      <dt class="text-ink-muted">{{ t('home.nextCharge') }}</dt>
                      <dd class="text-right">
                        @if (acc.nextCharge) {
                          <strong class="block text-ink-strong">{{
                            money(acc.nextCharge.outstanding, acc.currencyCode)
                          }}</strong>
                          <span class="block text-xs text-ink-muted">{{
                            t('home.chargeDue', {
                              description: acc.nextCharge.description || t('home.charge'),
                              date: chargeDate(acc.nextCharge.dueDate),
                            })
                          }}</span>
                        } @else {
                          <span class="text-ink-muted">{{ t('home.noCharges') }}</span>
                        }
                      </dd>
                    </div>
                    <div class="flex min-h-11 items-center justify-between gap-3 py-2">
                      <dt class="text-ink-muted">{{ t('home.lastPayment') }}</dt>
                      <dd class="text-right">
                        @if (acc.lastPayment) {
                          <strong class="block text-ink-strong">{{
                            money(acc.lastPayment.amount, acc.currencyCode)
                          }}</strong>
                          <span class="block text-xs text-ink-muted">{{ chargeDate(acc.lastPayment.paidAt) }}</span>
                        } @else {
                          <span class="text-ink-muted">{{ t('home.noPayments') }}</span>
                        }
                      </dd>
                    </div>
                  </dl>
                  <a
                    uiButton
                    variant="secondary"
                    routerLink="/parent/finances"
                    class="mt-2 w-full"
                    (click)="rememberSelection()"
                    >{{ t('home.viewAccount') }}</a
                  >
                }
              </div>
            </section>
          }
        </div>

        <div class="mt-6 flex flex-wrap gap-6">
          <section uiCard bleed class="min-w-0 flex-[999_1_560px]" aria-labelledby="teacher-messages-title">
            <div uiCardBody>
              <div class="flex items-center justify-between">
                <h2 id="teacher-messages-title" class="text-base font-semibold text-ink-strong">
                  {{ t('home.messages') }}
                </h2>
                <a routerLink="/communication/direct" class="link link-primary text-sm" (click)="rememberSelection()"
                  >{{ t('home.goToMessages') }}</a
                >
              </div>
              @if (child.messages.length === 0) {
                <lib-empty-state
                  [title]="t('home.noMessages')"
                  [description]="t('home.noMessagesText', { name: child.student.firstName })"
                  icon="mail"
                />
              } @else {
                <ul class="mt-1 flex flex-col">
                  @for (m of child.messages; track m.id) {
                    <li class="border-t border-line first:border-t-0">
                      <a
                        [routerLink]="['/communication/direct', m.id]"
                        class="flex min-h-11 items-start gap-3 py-2.5 text-ink hover:no-underline"
                        (click)="rememberSelection()"
                      >
                        <span
                          class="mt-1.5 size-2 shrink-0 rounded-full"
                          [class]="m.unread ? 'bg-primary' : 'bg-transparent'"
                          [attr.aria-label]="m.unread ? t('home.unread') : null"
                          [attr.role]="m.unread ? 'img' : null"
                        ></span>
                        <span class="min-w-0 flex-1">
                          <span class="flex flex-wrap items-center gap-x-2">
                            <span class="font-medium text-ink-strong">{{ m.senderName }}</span>
                            <span class="text-xs text-ink-muted">{{ m.lastMessageAt | timeAgo }}</span>
                          </span>
                          <span class="block truncate text-xs text-ink-muted">{{ m.title }}</span>
                          <span class="line-clamp-2 text-sm text-ink">{{ m.preview }}</span>
                        </span>
                      </a>
                    </li>
                  }
                </ul>
              }
            </div>
          </section>

          <div class="min-w-0 flex-[1_1_340px]">
            <app-recent-channel-posts [studentId]="selectedId()" />
          </div>
        </div>

        <section uiCard class="mt-6" aria-labelledby="trend-title">
          <div uiCardBody>
            <h2 id="trend-title" class="text-base font-semibold text-ink-strong">
              {{ t('home.progressOf', { name: child.student.firstName }) }}
            </h2>
            <ui-chart-placeholder
              class="mt-2 h-56"
              shape="line"
              [kind]="t('home.line')"
              [description]="t('home.lineText')"
              source="grade-report / grade_metrics"
            />
          </div>
        </section>
      }
    }
  `,
})
export default class ParentHome {
  protected readonly formats = inject(Formats);
  #ctx = inject(ParentContext);
  #router = inject(Router);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(FAMILY_TEXTS);

  // ── HOM-001-S06: child switcher, alerts and KPIs of the selected child ───
  public childrenRes = httpResource<ParentChildren>(() => '/api/v1/home/parent/children');
  public children = computed(() => loaded(this.childrenRes)?.children ?? []);

  /** The context's child while it is still linked, else the default (most alerts, BR-HOM-001.9). */
  public selectedId = computed(() => {
    const list = this.children();
    const chosen = this.#ctx.selectedChild()?.studentId;
    if (chosen && list.some((c) => c.studentId === chosen)) return chosen;
    return loaded(this.childrenRes)?.defaultStudentId ?? list[0]?.studentId ?? null;
  });

  public home = httpResource<ParentChildHome>(() => {
    // The API writes the alerts in the language on screen: a switch asks again.
    this.#i18n.language();
    const id = this.selectedId();
    return id ? `/api/v1/home/parent/child/${id}` : undefined;
  });

  protected readonly childData = keptValue(this.home, () => this.selectedId());
  protected readonly loadingChild = computed(() => this.home.isLoading() && !this.childData());

  public alerts = computed(() => this.childData()?.alerts ?? []);

  protected readonly attentionTitle = computed(() => {
    const name = this.childData()?.student.firstName;
    return name ? this.t('home.needsAttentionFor', { name }) : this.t('home.needsAttention');
  });

  public greeting = computed(() => {
    const name = loaded(this.childrenRes)?.firstName;
    return name ? this.t('home.greeting', { name }) : this.t('home.greetingNoName');
  });

  public averageValue = computed(() => {
    if (this.loadingChild()) return '…';
    const kpis = this.childData()?.kpis;
    return kpis ? averageKpi(kpis, this.formats.language()).value : '—';
  });

  public averageHelper = computed(() => {
    if (this.home.error()) return this.t('home.loadFailed');
    const kpis = this.childData()?.kpis;
    return kpis ? averageKpi(kpis, this.formats.language()).helper : this.t('home.thisPeriod');
  });

  public attendanceValue = computed(() => {
    if (this.loadingChild()) return '…';
    const kpis = this.childData()?.kpis;
    return kpis ? attendanceKpi(kpis, this.formats.language()).value : '—';
  });

  public attendanceHelper = computed(() => {
    const kpis = this.childData()?.kpis;
    return kpis ? attendanceKpi(kpis, this.formats.language()).helper : this.t('home.noPeriod');
  });

  public pendingValue = computed(() =>
    this.loadingChild() ? '…' : String(this.childData()?.kpis.pending.total ?? '—'),
  );

  public pendingHelper = computed(() => {
    const kpis = this.childData()?.kpis;
    return kpis ? pendingKpi(kpis, this.formats.language()).helper : this.t('home.nothingDue');
  });

  public balanceValue = computed(() => {
    const home = this.childData();
    if (this.loadingChild()) return '…';
    return home ? (balanceKpi(home.kpis, home.currencyCode, this.formats.language())?.value ?? '—') : '—';
  });

  public balanceHelper = computed(() => {
    const home = this.childData();
    return home ? (balanceKpi(home.kpis, home.currencyCode, this.formats.language())?.helper ?? '') : '';
  });

  select(child: ParentChild) {
    this.#ctx.select(this.toLinked(child));
  }

  /** Downstream parent pages read the child from ParentContext. */
  rememberSelection() {
    const child = this.children().find((c) => c.studentId === this.selectedId());
    if (child) this.#ctx.select(this.toLinked(child));
  }

  writeToTeacher() {
    this.rememberSelection();
    this.#router.navigate(['/communication/direct']);
  }

  linkChild() {
    this.#router.navigate(['/parent/portal']);
  }

  initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }

  alertIcon(kind: AlertKind): UiIconName {
    return ALERT_ICONS[kind];
  }

  money(amount: number, currency: string) {
    return this.formats.current().money(amount, currency);
  }

  private toLinked(child: ParentChild): LinkedChild {
    return {
      studentId: child.studentId,
      name: child.name,
      schoolId: child.school.id,
      schoolName: child.school.name,
      organizationId: child.organizationId,
      classGroupName: child.classGroup?.name ?? null,
    };
  }

  // ── HOM-001-S07: work, grades, teacher messages, account ─────────────────
  /** Only fetched when the child home includes a balance, i.e. the parent may see finances (BR-HOM-001.16). */
  public account = httpResource<ParentAccount>(() => {
    const id = this.selectedId();
    const balance = this.childData()?.kpis.balance;
    return id && balance !== undefined && balance !== null ? `/api/v1/home/parent/child/${id}/account` : undefined;
  });

  protected readonly accountData = computed(() => loaded(this.account));

  protected readonly bandBadge: Record<string, BadgeTone> = GRADE_BAND_TONES;
  public currentMonth = computed(() => this.formats.current().monthName(new Date(), { timeZone: 'UTC' }));

  typeOf(item: WorkItem): { label: string; tone: BadgeTone } {
    return assignmentTypeOf(item, this.formats.language());
  }

  statusOf(item: WorkItem): { label: string; tone: BadgeTone } {
    return workStatusOf(item, this.formats.language());
  }

  accountStatus(acc: ParentAccount): { label: string; tone: BadgeTone } {
    return accountStatusOf(acc.status, this.formats.language());
  }

  dueLabel(item: WorkItem): string {
    return workDueLabel(item, this.formats.language());
  }

  gradeDate(iso: string): string {
    // A grade's date is a calendar day held as midnight UTC.
    return this.formats.current().dayMonth(iso, { timeZone: 'UTC' });
  }

  /** `YYYY-MM-DD` calendar dates (charges, payments). */
  chargeDate(date: string): string {
    return this.formats.current().weekdayDate(date, { timeZone: 'UTC' });
  }

  gradeText(n: number): string {
    return oneDecimal(this.formats.current(), n);
  }
}
