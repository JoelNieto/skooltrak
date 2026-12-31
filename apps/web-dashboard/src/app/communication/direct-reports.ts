import {
  AppDatePipe,
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Icon,
  MessageBubble,
  PageHeader,
  Spinner,
  Toast,
  UiInput,
} from '#/ui';
import { DirectReport, DirectReview, SCHOOL_STAFF } from '@/shared';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { actionErrorText, isRefusal } from './action-error';
import { CommunicationApi } from './communication-api';
import { DIRECT_TEXTS } from './i18n/direct.texts';
import { onLanguageChange } from './on-language-change';
import { storedReasonText } from './report-reasons';

const API = '/api/v1/communication';

/**
 * COM-003 FR .20, BR .14: the organization's reported direct conversations, for its admins. A reported
 * conversation opens read-only; every opening is logged and shown here. Admins resolve a report
 * with a note. Conversations nobody reported stay private to their two participants (BR .9).
 */
@Component({
  selector: 'app-direct-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppDatePipe,
    Alert,
    Badge,
    Button,
    Card,
    CardBody,
    EmptyState,
    FormsModule,
    Icon,
    MessageBubble,
    PageHeader,
    RouterLink,
    Spinner,
    UiInput,
  ],
  template: `
    <lib-page-header
      [breadcrumbs]="[
        { label: t('home'), link: '/' },
        { label: t('directMessages'), link: '/communication/direct' },
        { label: t('reports.title') },
      ]"
      [title]="t('reports.title')"
      [subtitle]="t('reports.subtitle')"
    />

    <div class="grid gap-4 md:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
      <section uiCard [attr.aria-label]="t('reports.list')">
        <div uiCardBody class="p-0">
          @if (reports.isLoading() && !reports.hasValue()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (reports.error()) {
            <div uiAlert tone="danger" role="alert" class="m-3">
              <span>{{ t('reports.loadError') }}</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="reports.reload()">{{ t('retry') }}</button>
            </div>
          } @else {
            <ul class="flex flex-col" [attr.aria-label]="t('reports.list')">
              @for (r of reports.hasValue() ? reports.value() : []; track r.id) {
                <li class="border-t border-line first:border-t-0">
                  <a
                    [routerLink]="['/communication/direct-reports', r.conversationId]"
                    class="block px-4 py-3 hover:bg-surface-2"
                    [class.bg-surface-2]="r.conversationId === id()"
                  >
                    <span class="flex items-center justify-between gap-2">
                      <span class="truncate font-medium text-ink-strong">{{ r.staff.name }} · {{ r.parent.name }}</span>
                      @if (r.resolvedAt) {
                        <span uiBadge size="sm">{{ t('reports.resolved') }}</span>
                      } @else {
                        <span uiBadge tone="warning" size="sm">{{ t('reports.open') }}</span>
                      }
                    </span>
                    @if (r.student) {
                      <span class="block text-xs text-ink-muted">{{ t('about', { name: r.student.name }) }}</span>
                    }
                    <span class="block truncate text-sm text-ink">{{ reasonOf(r) }}</span>
                    <span class="block text-xs text-ink-muted">
                      {{ t('reports.reportedBy', { name: r.reportedBy.name }) }} · {{ r.createdAt | appDate: 'dateTime' }}
                    </span>
                  </a>
                </li>
              } @empty {
                <li class="p-4">
                  <lib-empty-state [title]="t('reports.none')" icon="flag" />
                </li>
              }
            </ul>
          }
        </div>
      </section>

      <section uiCard [attr.aria-label]="t('reports.conversation')">
        <div uiCardBody>
          @if (!id()) {
            <lib-empty-state
              [title]="t('reports.choose')"
              [description]="t('reports.chooseHint')"
              icon="flag"
            />
          } @else if (review.isLoading() && !review.hasValue()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (review.error()) {
            <lib-empty-state
              [title]="refused() ? t('thread.unavailable') : t('thread.loadError')"
              [description]="refused() ? t('reports.onlyOpen') : loadErrorLine()"
              icon="circle-alert"
              color="warning"
              [actionLabel]="refused() ? undefined : t('retry')"
              (action)="review.reload()"
            />
          } @else if (review.hasValue()) {
            @let c = review.value();
            <header class="mb-3">
              <h2 class="text-lg font-semibold text-ink-strong">{{ staffName(c) }} · {{ c.parent.name }}</h2>
              @if (c.student) {
                <p class="text-sm text-ink-muted">{{ t('about', { name: c.student.name }) }}</p>
              }
            </header>
            <div uiAlert tone="info" class="mb-4">
              <ui-icon name="eye" />
              <span>{{ t('reports.readOnly') }}</span>
            </div>

            <section [attr.aria-label]="t('reports.messages')" class="mb-6 grid gap-2">
              @for (m of c.messages; track m.id) {
                <lib-message-bubble
                  [body]="m.body"
                  [mentions]="m.mentions"
                  [senderName]="m.sender?.name ?? '—'"
                  [sentAt]="m.createdAt | appDate: 'dateTime'"
                  [mine]="m.sender?.id === c.staff.id"
                />
              } @empty {
                <p class="text-sm text-ink-muted">{{ t('reports.noMessages') }}</p>
              }
            </section>

            <section aria-labelledby="reports-title" class="mb-6">
              <h3 id="reports-title" class="mb-2 text-sm font-semibold text-ink-strong">{{ t('reports.list') }}</h3>
              <ul class="grid gap-3">
                @for (r of c.reports; track r.id) {
                  <li class="rounded-box border border-line p-3">
                    <p class="text-sm text-ink-strong">{{ reasonOf(r) }}</p>
                    <p class="text-xs text-ink-muted">
                      {{ r.reportedBy.name }} · {{ r.createdAt | appDate: 'dateTime' }}
                    </p>
                    @if (r.resolvedAt) {
                      <p class="mt-2 text-sm text-ink">
                        <span uiBadge size="sm">{{ t('reports.resolved') }}</span>
                        {{ r.resolution }} — {{ r.resolvedBy?.name }}, {{ r.resolvedAt | appDate: 'dateTime' }}
                      </p>
                    } @else {
                      <form
                        class="mt-2 grid gap-2"
                        (submit)="resolve($event, r)"
                        [attr.aria-label]="t('reports.resolveLabel', { name: r.reportedBy.name })"
                      >
                        <textarea
                          uiInput
                          rows="2"
                          [name]="'resolution-' + r.id"
                          [attr.aria-label]="t('reports.resolutionLabel')"
                          [placeholder]="t('reports.resolutionPlaceholder')"
                          [ngModel]="resolutions()[r.id] ?? ''"
                          (ngModelChange)="setResolution(r.id, $event)"
                        ></textarea>
                        <div class="flex justify-end">
                          <button
                            uiButton
                            variant="primary"
                            size="sm"
                            type="submit"
                            [disabled]="!(resolutions()[r.id] ?? '').trim() || resolving() === r.id"
                          >
                            {{ t('reports.resolve') }}
                          </button>
                        </div>
                      </form>
                    }
                  </li>
                }
              </ul>
            </section>

            <section aria-labelledby="access-title">
              <h3 id="access-title" class="mb-2 text-sm font-semibold text-ink-strong">{{ t('reports.accesses') }}</h3>
              <ul class="grid gap-1 text-sm text-ink-muted">
                @for (a of c.accesses; track $index) {
                  <li>{{ a.admin.name }} · {{ a.accessedAt | appDate: 'dateTime' }}</li>
                }
              </ul>
            </section>
          }
        </div>
      </section>
    </div>
  `,
})
export default class DirectReports {
  #api = inject(CommunicationApi);
  #toast = inject(Toast);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(DIRECT_TEXTS);

  /** Route param: the reported conversation open on the right. */
  readonly id = input<string>();
  readonly reports = httpResource<DirectReport[]>(() => `${API}/direct/reports`);
  /** BR .14: opening it is logged by the API. */
  readonly review = httpResource<DirectReview>(() => {
    const id = this.id();
    return id ? `${API}/direct/reports/conversations/${id}` : undefined;
  });
  readonly resolutions = signal<Record<string, string>>({});
  readonly resolving = signal<string | null>(null);

  /** A refusal means there is no open report to review; anything else is a load that failed. */
  protected readonly refused = computed(() => isRefusal(this.review.error()));
  protected readonly loadErrorLine = loadErrorText(
    () => this.review.error(),
    this.#i18n.language,
    () => this.t('checkConnection'),
  );

  constructor() {
    // The API writes "School staff" in the reader's language. Only the list is asked again: reading the
    // conversation would record another access.
    onLanguageChange(() => this.reports.reload());
  }

  protected reasonOf(report: DirectReport): string {
    return storedReasonText(report.reason, this.t);
  }

  /** The school inbox's side of a review takes its name from the list, which follows the language. */
  protected staffName(review: DirectReview): string {
    if (review.staff.id !== SCHOOL_STAFF.id || !this.reports.hasValue()) return review.staff.name;
    return this.reports.value().find((r) => r.conversationId === review.conversationId)?.staff.name ?? review.staff.name;
  }

  setResolution(reportId: string, value: string) {
    this.resolutions.update((r) => ({ ...r, [reportId]: value }));
  }

  async resolve(event: Event, report: DirectReport) {
    event.preventDefault();
    const resolution = (this.resolutions()[report.id] ?? '').trim();
    if (!resolution) return;
    this.resolving.set(report.id);
    try {
      await this.#api.resolveDirectReport(report.id, resolution);
      this.#toast.showSuccess(this.t('reports.resolvedToast'));
      this.reports.reload();
      this.review.reload();
    } catch (e) {
      this.#toast.showError(actionErrorText(e, this.#i18n));
    } finally {
      this.resolving.set(null);
    }
  }
}
