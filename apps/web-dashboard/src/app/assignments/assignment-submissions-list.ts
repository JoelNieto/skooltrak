import {
  Button,
  Icon,
  Toast,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiIconName,
  UiPaginator,
  UiSelect,
  UiSortHeader,
  UiStatus,
  UiTable,
  UiTableCount,
  UiTableEmpty,
  UiTableError,
  UiTableNoResults,
  UiTablePanel,
  UiTableSearch,
  UiTableSkeleton,
  UiTableToolbar,
  clientRows,
  listState,
  tableQuery,
  Formats,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { fileSize } from '../core/formatting';
import { I18n } from '../core/i18n/i18n';
import { refusalText } from '../gradebook/refusal-text';
import { ASSIGNMENTS_TEXTS } from './i18n/assignments.texts';

type SubmissionFilter = '' | 'submitted' | 'pending' | 'unreviewed';

@Component({
  selector: 'app-assignment-submissions-list',
  imports: [
    Button,
    FormsModule,
    Icon,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiPaginator,
    UiSelect,
    UiSortHeader,
    UiStatus,
    UiTable,
    UiTableCount,
    UiTableEmpty,
    UiTableError,
    UiTableNoResults,
    UiTablePanel,
    UiTableSearch,
    UiTableSkeleton,
    UiTableToolbar,
  ],
  template: `
    <div class="space-y-4">
      @let students = studentsList.rows() ?? [];
      @if (students.length) {
        <div class="flex items-center justify-between mb-4">
          <div class="stats shadow">
            <div class="stat py-2 px-4">
              <div class="stat-title text-xs">{{ t('review.submitted') }}</div>
              <div class="stat-value text-lg text-success">
                {{ getSubmittedCount(students) }}
              </div>
            </div>
            <div class="stat py-2 px-4">
              <div class="stat-title text-xs">{{ t('review.pending') }}</div>
              <div class="stat-value text-lg text-warning">
                {{ getPendingCount(students) }}
              </div>
            </div>
            <div class="stat py-2 px-4">
              <div class="stat-title text-xs">{{ t('review.total') }}</div>
              <div class="stat-value text-lg">{{ students.length }}</div>
            </div>
          </div>
        </div>
      }

      <ui-table-panel>
        <ui-table-toolbar [label]="t('review.filter')">
          <ui-table-search [query]="query" [placeholder]="t('review.search')" />
          <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
            <ui-field [label]="t('review.status')">
              <select uiSelect [(ngModel)]="query.filters.status">
                <option value="">{{ t('review.statuses.all') }}</option>
                <option value="submitted">{{ t('review.statuses.submitted') }}</option>
                <option value="pending">{{ t('review.statuses.pending') }}</option>
                <option value="unreviewed">{{ t('review.statuses.unreviewed') }}</option>
              </select>
            </ui-field>
          </ui-filter-menu>
          <ui-table-count [total]="view.total()" [one]="t('review.one')" [other]="t('review.many')" />
          @if (query.activeFilters()) {
            <ng-container uiToolbarChips>
              <ui-filter-chip
                [label]="t('review.statusChip', { name: t(statusKey()) })"
                (remove)="query.filters.status.set('')"
              />
              <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">{{ t('review.clearFilters') }}</button>
            </ng-container>
          }
        </ui-table-toolbar>
        <table uiTable [(sort)]="query.sort" [attr.aria-busy]="studentsResource.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="name">{{ t('review.student') }}</th>
              <th uiSortHeader="status">{{ t('review.status') }}</th>
              <th uiSortHeader="submittedAt">{{ t('review.submittedAt') }}</th>
              <th>{{ t('review.file') }}</th>
              <th><span class="sr-only">{{ t('review.actions') }}</span></th>
            </tr>
          </thead>
          @switch (studentsList.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [rows]="query.pageSize()" [columns]="5"></tbody>
            }
            @case ('error') {
              <tbody>
                <tr
                  uiTableError
                  [columns]="5"
                  [title]="t('review.loadFailed')"
                  (retry)="studentsResource.reload()"
                ></tr>
              </tbody>
            }
            @case ('ready') {
              <tbody>
                @for (student of view.rows(); track student.id) {
                  @let submission = student.assignmentSubmissions[0];
                  <tr>
                    <td>
                      <div class="font-medium">
                        {{ student.fatherName }} {{ student.motherName }},
                        {{ student.firstName }}
                      </div>
                    </td>
                    <td>
                      @if (submission) {
                        <div class="flex flex-wrap gap-x-4 gap-y-1">
                          <span uiStatus tone="success">{{ t('review.done') }}</span>
                          @if (submission.reviewedAt) {
                            <span uiStatus tone="info">{{ t('review.reviewed') }}</span>
                          }
                        </div>
                      } @else {
                        <span uiStatus tone="warning">{{ t('review.notDone') }}</span>
                      }
                    </td>
                    <td class="text-ink-muted text-sm">
                      @if (submission) {
                        {{ formatSubmissionDate(submission.submittedAt) }}
                      } @else {
                        -
                      }
                    </td>
                    <td>
                      @if (submission) {
                        <div class="flex items-center gap-2">
                          <ui-icon
                            [name]="getFileIcon(submission.file.mimeType)"
                            class="text-lg"
                            [class.text-error]="submission.file.mimeType.includes('pdf')"
                            [class.text-info]="
                              submission.file.mimeType.includes('word') || submission.file.mimeType.includes('document')
                            "
                          />
                          <span class="text-sm truncate max-w-37.5">
                            {{ submission.file.name }}
                          </span>
                          <span class="text-xs text-ink-subtle"> ({{ formatBytes(submission.file.size) }}) </span>
                        </div>
                      } @else {
                        <span class="text-ink-subtle text-sm">-</span>
                      }
                    </td>
                    <td>
                      <div class="flex items-center justify-end gap-1">
                        @if (submission) {
                          <button
                            uiButton
                            variant="ghost"
                            size="sm"
                            type="button"
                            [loading]="reviewingId() === submission.id"
                            [disabled]="reviewingId() === submission.id"
                            (click)="toggleReviewed(submission)"
                          >
                            {{ submission.reviewedAt ? t('review.unmark') : t('review.mark') }}
                          </button>
                        }
                        @let fileId = submission?.file?.id;
                        @if (fileId) {
                          <button
                            uiButton
                            [loading]="downloadingFileId() === fileId"
                            variant="ghost"
                            size="sm"
                            (click)="downloadFile(fileId)"
                            [disabled]="downloadingFileId() === fileId"
                          >
                            @if (!(downloadingFileId() === fileId)) {
                              <ui-icon name="download" />
                              <span class="sr-only">{{ t('review.download', { file: submission.file.name }) }}</span>
                            }
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  @if (query.filtered()) {
                    <tr uiTableNoResults [columns]="5" (clear)="query.clear()"></tr>
                  } @else {
                    <tr uiTableEmpty [columns]="5" icon="users" [title]="t('review.empty')"></tr>
                  }
                }
              </tbody>
            }
          }
        </table>
        <ui-paginator [query]="query" [total]="view.total()" />
      </ui-table-panel>
    </div>
  `,
})
export default class AssignmentSubmissionsList {
  protected readonly formats = inject(Formats);
  assignmentId = input.required<string>();

  private http = inject(HttpClient);
  private toast = inject(Toast);
  protected readonly t = inject(I18n).area(ASSIGNMENTS_TEXTS);

  downloadingFileId = signal<string | null>(null);
  reviewingId = signal<string | null>(null);

  studentsResource = httpResource<
    {
      id: string;
      firstName: string;
      fatherName: string;
      motherName: string | null;
      assignmentSubmissions: Array<{
        id: string;
        reviewedAt?: string | null;
        submittedAt?: string | Date | null;
        file: { id: string; name: string; mimeType: string; size: number };
      }>;
    }[]
  >(() => `/api/v1/assignment-submissions/students-for-assignment/${this.assignmentId()}`);

  /** students with smooth loading: rows stay while the list reloads after a review. */
  protected readonly studentsList = listState(this.studentsResource);

  /** The whole class on one page by default (a roster), alphabetical by surname. */
  protected readonly query = tableQuery({
    sort: { active: 'name', direction: 'asc' },
    pageSize: 50,
    filters: { status: '' as SubmissionFilter },
  });
  protected statusKey() {
    return `review.statuses.${this.query.filters.status() || 'all'}` as const;
  }
  protected readonly view = clientRows(this.studentsList.rows, this.query, {
    search: (s) => [s.firstName, s.fatherName, s.motherName ?? ''],
    sort: {
      name: (s) => `${s.fatherName} ${s.motherName ?? ''} ${s.firstName}`,
      // Pending first when ascending, then delivered, then reviewed.
      status: (s) => (!s.assignmentSubmissions[0] ? 0 : s.assignmentSubmissions[0].reviewedAt ? 2 : 1),
      submittedAt: (s) => (s.assignmentSubmissions[0]?.submittedAt as string | Date | undefined) ?? null,
    },
    filter: (s, f) => {
      const submission = s.assignmentSubmissions[0];
      switch (f.status) {
        case 'submitted':
          return !!submission;
        case 'pending':
          return !submission;
        case 'unreviewed':
          return !!submission && !submission.reviewedAt;
        default:
          return true;
      }
    },
  });

  /** BR-HOM-001.17: the course's teacher marks a submission reviewed (feeds "Entregas por revisar"). */
  async toggleReviewed(submission: { id: string; reviewedAt?: string | null }) {
    if (this.reviewingId() === submission.id) return;
    this.reviewingId.set(submission.id);
    try {
      await firstValueFrom(
        this.http.patch(`/api/v1/assignment-submissions/${submission.id}/review`, { reviewed: !submission.reviewedAt }),
      );
      this.studentsResource.reload();
    } catch (error) {
      this.toast.showError(refusalText(error, this.t('review.reviewFailed')));
    } finally {
      this.reviewingId.set(null);
    }
  }

  getSubmittedCount(students: Array<{ assignmentSubmissions?: unknown[] }>): number {
    return students.filter((s) => (s.assignmentSubmissions?.length ?? 0) > 0).length;
  }

  getPendingCount(students: Array<{ assignmentSubmissions?: unknown[] }>): number {
    return students.filter((s) => (s.assignmentSubmissions?.length ?? 0) === 0).length;
  }

  async downloadFile(fileId: string) {
    this.downloadingFileId.set(fileId);
    try {
      const res = await firstValueFrom(
        this.http.get<{ downloadUrl?: string }>(`/api/v1/assignment-submissions/download-url/${fileId}`),
      );
      const url = res?.downloadUrl;
      if (url) {
        window.open(url, '_blank');
      }
    } catch (error) {
      this.toast.showError(refusalText(error, this.t('review.downloadFailed')));
    } finally {
      this.downloadingFileId.set(null);
    }
  }

  formatSubmissionDate(value: unknown): string {
    if (value == null) return '-';
    const date = value instanceof Date ? value : new Date(String(value));
    return this.formats.current().dateTime(date) || '-';
  }

  getFileIcon(mimeType: string): UiIconName {
    if (mimeType.includes('pdf')) return 'file-text';
    if (mimeType.includes('image')) return 'image';
    if (mimeType.includes('word') || mimeType.includes('document')) return 'file-text';
    if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return 'sheet';
    return 'file';
  }

  formatBytes(bytes: number): string {
    return fileSize(this.formats.current(), bytes);
  }
}
