import { Alert, Badge, Button, EmptyState, Icon, ModalFooter, Toast, UiInputGroup } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { refusalText } from '../gradebook/refusal-text';
import { COURSE_TEXTS } from './i18n/course.texts';

export interface RosterStudent {
  id: string;
  name: string;
  initials: string;
  documentId: string;
  classGroup: { id: string; name: string } | null;
}

export interface RosterEntry {
  student: RosterStudent;
  source: 'PLAN' | 'MANUAL';
  excluded: boolean;
  addedBy: string | null;
}

/**
 * An admin manages a course's roster (ACA-001 FR .19, BR .15): who is in it and why (*Plan de
 * estudio* / *Agregado*), adding a student from the course's school (an elective) and removing one
 * (an exemption; a plan student can be restored). Closes with `true` when the roster changed.
 */
@Component({
  selector: 'app-course-roster-dialog',
  imports: [Alert, Badge, Button, EmptyState, Icon, UiInputGroup, ModalFooter],
  template: `
    <div class="flex flex-col gap-5">
      <section aria-labelledby="roster-add" class="flex flex-col gap-2">
        <h3 id="roster-add" class="text-sm font-semibold text-ink-strong">{{ t('roster.addTitle') }}</h3>
        <label uiInputGroup class="w-full">
          <ui-icon name="search" />
          <input
            type="search"
            [placeholder]="t('roster.searchPlaceholder')"
            [attr.aria-label]="t('roster.searchLabel')"
            [value]="search()"
            (input)="search.set($any($event.target).value)"
          />
        </label>
        @if (search().trim().length >= 2) {
          @if (found(); as list) {
            @if (list.length) {
              <ul class="flex max-h-48 flex-col overflow-y-auto rounded-lg border border-line" [attr.aria-label]="t('roster.results')">
                @for (s of list; track s.id) {
                  <li class="flex items-center justify-between gap-3 border-b border-line px-3 py-2 last:border-b-0">
                    <div class="min-w-0">
                      <div class="truncate text-sm font-medium text-ink-strong">{{ s.name }}</div>
                      <div class="text-xs text-ink-muted">
                        {{ s.documentId }} · {{ s.classGroup?.name ?? t('roster.noGroup') }}
                      </div>
                    </div>
                    <button uiButton size="sm" variant="secondary" type="button" [disabled]="busy()" (click)="add(s)">
                      <ui-icon name="plus" />
                      {{ t('roster.add') }}
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p class="text-xs text-ink-muted">{{ t('roster.noCandidates') }}</p>
            }
          } @else if (candidates.error()) {
            <div uiAlert tone="danger" role="alert">
              <span class="flex-1">{{ t('roster.searchFailed') }}</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="candidates.reload()">
                {{ t('retry') }}
              </button>
            </div>
          }
        }
      </section>

      <section aria-labelledby="roster-list" class="flex flex-col gap-2">
        <h3 id="roster-list" class="text-sm font-semibold text-ink-strong">
          {{ t('roster.students') }} <span class="font-normal text-ink-muted">· {{ activeCount() }}</span>
        </h3>
        @if (entries(); as entries) {
          @if (entries.length) {
            <ul
              class="flex max-h-80 flex-col overflow-y-auto rounded-lg border border-line"
              [attr.aria-label]="t('roster.students')"
            >
              @for (e of entries; track e.student.id) {
                <li
                  class="flex items-center justify-between gap-3 border-b border-line px-3 py-2 last:border-b-0"
                  [class.opacity-60]="e.excluded"
                >
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="truncate text-sm font-medium text-ink-strong">{{ e.student.name }}</span>
                      @if (e.excluded) {
                        <span uiBadge size="sm" tone="warning">{{ t('roster.excluded') }}</span>
                      } @else if (e.source === 'MANUAL') {
                        <span uiBadge size="sm" tone="action">{{ t('roster.added') }}</span>
                      } @else {
                        <span uiBadge size="sm">{{ t('roster.plan') }}</span>
                      }
                    </div>
                    <div class="text-xs text-ink-muted">
                      {{ e.student.classGroup?.name ?? t('roster.noGroup') }}
                      @if (e.source === 'MANUAL' && e.addedBy) {
                        · {{ t('roster.addedBy', { name: e.addedBy }) }}
                      }
                    </div>
                  </div>
                  @if (e.excluded) {
                    <button
                      uiButton
                      size="sm"
                      variant="ghost"
                      type="button"
                      [disabled]="busy()"
                      (click)="add(e.student)"
                    >
                      <ui-icon name="undo-2" />
                      {{ t('roster.restore') }}
                    </button>
                  } @else {
                    <button
                      uiButton
                      size="sm"
                      variant="ghost"
                      type="button"
                      [disabled]="busy()"
                      [attr.aria-label]="t('roster.removeName', { name: e.student.name })"
                      (click)="remove(e)"
                    >
                      <ui-icon name="x" />
                      {{ t('roster.remove') }}
                    </button>
                  }
                </li>
              }
            </ul>
            <p class="text-xs text-ink-muted">
              {{ t('roster.note') }}
            </p>
          } @else {
            <lib-empty-state icon="users" [title]="t('roster.empty')" [description]="t('roster.emptyText')" />
          }
        } @else if (roster.error()) {
          <div uiAlert tone="danger" role="alert">
            <span class="flex-1">{{ t('roster.loadFailed') }}</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="roster.reload()">{{ t('retry') }}</button>
          </div>
        }
      </section>

      <div uiModalFooter class="flex justify-end">
        <button uiButton variant="primary" type="button" (click)="closeModal.emit(changed())">{{ t('done') }}</button>
      </div>
    </div>
  `,
})
export default class CourseRosterDialog {
  readonly data = input.required<{ courseId: string }>();
  readonly closeModal = output<boolean>();
  #http = inject(HttpClient);
  #toast = inject(Toast);
  protected readonly t = inject(I18n).area(COURSE_TEXTS);

  protected readonly search = signal('');
  protected readonly busy = signal(false);
  protected readonly changed = signal(false);
  protected readonly url = computed(() => `/api/v1/courses/${this.data().courseId}/roster`);

  protected readonly roster = httpResource<RosterEntry[]>(() => this.url());
  protected readonly candidates = httpResource<RosterStudent[]>(() => {
    const search = this.search().trim();
    return search.length >= 2 ? { url: `${this.url()}/candidates`, params: { search } } : undefined;
  });
  protected readonly entries = computed(() => loaded(this.roster));
  protected readonly found = computed(() => loaded(this.candidates));
  protected readonly activeCount = computed(() => (this.entries() ?? []).filter((e) => !e.excluded).length);

  protected async add(student: RosterStudent): Promise<void> {
    await this.#run(
      () => firstValueFrom(this.#http.post(this.url(), { studentId: student.id })),
      () => this.t('roster.addedToast', { name: student.name }),
    );
  }

  protected async remove(entry: RosterEntry): Promise<void> {
    await this.#run(
      () => firstValueFrom(this.#http.delete(`${this.url()}/${entry.student.id}`)),
      () => this.t('roster.removedToast', { name: entry.student.name }),
    );
  }

  async #run(action: () => Promise<unknown>, done: () => string): Promise<void> {
    // A second click before the buttons are drawn disabled changes nothing.
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await action();
      this.changed.set(true);
      this.roster.reload();
      this.candidates.reload();
      this.#toast.showSuccess(done());
    } catch (e) {
      this.#toast.showError(refusalText(e, this.t('roster.updateFailed')));
    } finally {
      this.busy.set(false);
    }
  }
}
