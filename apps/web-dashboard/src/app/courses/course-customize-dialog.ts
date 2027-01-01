import {
  Alert,
  Button,
  courseColorVar,
  CourseCover,
  Icon,
  ModalFooter,
  Toast,
  UiTab,
  UiTabContent,
  UiTabList,
  UiTabPanel,
  UiTabs,
} from '#/ui';
import { COURSE_COLORS, CourseColorKey, SUBJECT_ICONS, SubjectIconName } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { refusalText } from '../gradebook/refusal-text';
import { COURSE_TEXTS } from './i18n/course.texts';

const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const COVER_MAX_BYTES = 2 * 1024 * 1024;

/**
 * "Personalizar" a course (ACA-001 FR .3): its teacher or an admin sets its color and uploads or
 * removes its cover photo (BR .12). Closes with `true` when something changed.
 */
@Component({
  selector: 'app-course-customize-dialog',
  imports: [Alert, Button, CourseCover, Icon, UiTabs, UiTabList, UiTab, UiTabPanel, UiTabContent, ModalFooter],
  template: `
    <div class="flex flex-col gap-5">
      <ui-course-cover [color]="color()" [icon]="shownIcon()" [image]="coverUrl()" />

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-sm font-semibold text-ink-strong">{{ t('customize.color') }}</legend>
        <div class="flex flex-wrap gap-1">
          @for (c of colors; track c.key) {
            <label class="relative flex size-11 cursor-pointer items-center justify-center" [title]="t(colorKey(c.key))">
              <input
                type="radio"
                name="customize-color"
                class="peer sr-only"
                [value]="c.key"
                [checked]="color() === c.key"
                (change)="pickColor(c.key)"
                [attr.aria-label]="t(colorKey(c.key))"
              />
              <span
                class="flex size-9 items-center justify-center rounded-full ring-ink-strong ring-offset-2 ring-offset-surface-1 peer-checked:ring-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-action"
                [style.background-color]="colorVar(c.key)"
              >
                @if (color() === c.key) {
                  <ui-icon name="check" class="text-lg text-white" />
                }
              </span>
            </label>
          }
        </div>
        <p class="text-xs text-ink-muted">{{ t('customize.colorHint') }}</p>
      </fieldset>

      <section aria-labelledby="customize-cover" class="flex flex-col gap-3">
        <h3 id="customize-cover" class="text-sm font-semibold text-ink-strong">{{ t('customize.cover') }}</h3>
        <div uiTabs>
          <div uiTabList [(selectedTab)]="coverMode" [attr.aria-label]="t('customize.coverType')">
            <button uiTab value="icon"><ui-icon name="book-open" /> {{ t('customize.iconTab') }}</button>
            <button uiTab value="photo"><ui-icon name="image" /> {{ t('customize.photoTab') }}</button>
          </div>

          <div uiTabPanel value="icon" class="pt-3">
            <ng-template uiTabContent>
              <div class="flex flex-col gap-2">
                <div class="grid grid-cols-7 gap-1" role="radiogroup" [attr.aria-label]="t('customize.iconGroup')">
                  @for (i of icons; track i.name) {
                    <button
                      type="button"
                      role="radio"
                      class="flex size-10 items-center justify-center rounded-lg text-xl text-ink-strong hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-action"
                      [class.ring-2]="!coverUrl() && shownIcon() === i.name"
                      [class.ring-ink-strong]="!coverUrl() && shownIcon() === i.name"
                      [attr.aria-checked]="!coverUrl() && shownIcon() === i.name"
                      [attr.aria-label]="t(iconKey(i.name))"
                      [title]="t(iconKey(i.name))"
                      [disabled]="busy()"
                      (click)="pickIcon(i.name)"
                    >
                      <ui-icon [name]="i.name" />
                    </button>
                  }
                </div>
                <p class="text-xs text-ink-muted">
                  @if (icon()) {
                    <button type="button" class="link" [disabled]="busy()" (click)="pickIcon(null)">
                      {{ t('customize.subjectIcon') }}
                    </button>
                  } @else {
                    {{ t('customize.usingSubjectIcon') }}
                  }
                  @if (coverUrl()) {
                    {{ t('customize.iconRemovesPhoto') }}
                  }
                </p>
              </div>
            </ng-template>
          </div>

          <div uiTabPanel value="photo" class="pt-3">
            <ng-template uiTabContent>
              <div class="flex flex-col gap-2">
                <p class="text-xs text-ink-muted">
                  {{ t('customize.photoHint') }}
                </p>
                <div class="flex flex-wrap gap-2">
                  <label uiButton variant="secondary" size="sm" class="cursor-pointer" [class.opacity-50]="busy()">
                    <ui-icon name="upload" />
                    {{ coverUrl() ? t('customize.changePhoto') : t('customize.uploadPhoto') }}
                    <input
                      type="file"
                      class="sr-only"
                      accept="image/jpeg,image/png,image/webp"
                      [disabled]="busy()"
                      (change)="upload($event)"
                      [attr.aria-label]="t('customize.uploadLabel')"
                    />
                  </label>
                  @if (coverUrl()) {
                    <button
                      uiButton
                      variant="ghost"
                      size="sm"
                      type="button"
                      [disabled]="busy()"
                      (click)="removeCover()"
                    >
                      <ui-icon name="trash-2" />
                      {{ t('customize.removePhoto') }}
                    </button>
                  }
                </div>
              </div>
            </ng-template>
          </div>
        </div>
        @if (errorText(); as message) {
          <div uiAlert tone="danger">
            <span>{{ message }}</span>
          </div>
        }
      </section>

      <div uiModalFooter class="flex justify-end">
        <button uiButton variant="primary" type="button" (click)="closeModal.emit(changed())">{{ t('done') }}</button>
      </div>
    </div>
  `,
})
export default class CourseCustomizeDialog implements OnInit {
  readonly data = input.required<{
    courseId: string;
    color: string;
    /** The course's own icon; null: the subject's (`subjectIcon`). */
    icon: string | null;
    subjectIcon: string | null;
    coverUrl: string | null;
  }>();
  readonly closeModal = output<boolean>();
  #http = inject(HttpClient);
  #toast = inject(Toast);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(COURSE_TEXTS);

  protected readonly colorKey = (key: CourseColorKey) => `color.${key}` as const;
  protected readonly iconKey = (name: SubjectIconName) => `icon.${name}` as const;
  protected readonly colors = COURSE_COLORS;
  protected readonly icons = SUBJECT_ICONS;
  protected readonly icon = signal<string | null>(null);
  protected readonly shownIcon = computed(() => this.icon() ?? this.data().subjectIcon);
  /** Which kind of cover the dialog opens on: the photo when there is one. */
  protected readonly coverMode = signal('icon');
  protected readonly colorVar = courseColorVar;
  protected readonly color = signal('');
  protected readonly coverUrl = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** Kept on screen: the API's reason while the language is the one it answered in, else our own words. */
  protected readonly error = signal<ShownError<ErrorKey> | null>(null);
  protected readonly errorText = computed(() => {
    const error = this.error();
    return error && shownError(error, this.#i18n, this.t);
  });
  /** The color being saved: choosing it again changes nothing. */
  #savingColor: string | null = null;
  protected readonly changed = signal(false);
  protected readonly url = computed(() => `/api/v1/courses/${this.data().courseId}`);

  ngOnInit(): void {
    this.color.set(this.data().color);
    this.coverUrl.set(this.data().coverUrl);
    this.icon.set(this.data().icon);
    this.coverMode.set(this.data().coverUrl ? 'photo' : 'icon');
  }

  /** FR-ACA-001.3: an icon instead of a photo; null goes back to the subject's icon. */
  protected async pickIcon(icon: string | null): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      if (this.coverUrl()) {
        await firstValueFrom(this.#http.delete(`${this.url()}/cover`));
        this.coverUrl.set(null);
        this.changed.set(true);
      }
      await firstValueFrom(this.#http.patch(`${this.url()}/appearance`, { icon }));
      this.icon.set(icon);
      this.changed.set(true);
    } catch (e) {
      this.#fail(e, 'customize.iconFailed');
    } finally {
      this.busy.set(false);
    }
  }

  protected async pickColor(color: string): Promise<void> {
    if (this.#savingColor === color) return;
    this.#savingColor = color;
    const previous = this.color();
    this.color.set(color);
    try {
      await firstValueFrom(this.#http.patch(`${this.url()}/appearance`, { color }));
      this.changed.set(true);
    } catch (e) {
      this.color.set(previous);
      this.#toast.showError(refusalText(e, this.t('customize.colorFailed')));
    } finally {
      this.#savingColor = null;
    }
  }

  protected async upload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    if (!COVER_TYPES.includes(file.type) || file.size > COVER_MAX_BYTES) {
      this.error.set({ key: 'customize.coverRule' });
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await firstValueFrom(this.#http.post<{ coverUrl: string | null }>(`${this.url()}/cover`, form));
      this.coverUrl.set(res.coverUrl);
      this.changed.set(true);
    } catch (e) {
      this.#fail(e, 'customize.uploadFailed');
    } finally {
      this.busy.set(false);
    }
  }

  protected async removeCover(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      await firstValueFrom(this.#http.delete(`${this.url()}/cover`));
      this.coverUrl.set(null);
      this.changed.set(true);
    } catch (e) {
      this.#fail(e, 'customize.removeFailed');
    } finally {
      this.busy.set(false);
    }
  }

  #fail(error: unknown, key: ErrorKey): void {
    // A refusal's own reason (4xx); anything else is our words.
    const apiText = refusalText(error, '');
    this.error.set({ key, apiText: apiText || undefined, language: this.#i18n.language() });
  }
}

type ErrorKey =
  | 'customize.coverRule'
  | 'customize.iconFailed'
  | 'customize.uploadFailed'
  | 'customize.removeFailed';
