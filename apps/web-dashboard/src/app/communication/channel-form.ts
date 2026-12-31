import { Button, Card, CardBody, EmptyState, PageHeader, Toast, UiCheckbox, UiChoice, UiField, UiInput, UiRadio, UiSelect } from '#/ui';
import { ChannelReplyVisibilityKey, ChannelScopeKey, ChannelTarget, CREATABLE_CHANNEL_SCOPES } from '@/shared';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import Auth from '../auth/auth';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import Store from '../core/store';
import { actionError } from './action-error';
import { CommunicationApi } from './communication-api';
import { CHANNELS_TEXTS } from './i18n/channels.texts';

const TEACHER_SCOPES: ChannelScopeKey[] = ['COURSE', 'CLASS_GROUP'];

/**
 * COM-003 FR .1–.5: create a channel (level, target, audience, replies, visibility) or edit one.
 * `?scope=COURSE&targetId=…` pre-selects the level and target (from a course or group page).
 */
@Component({
  selector: 'app-channel-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, EmptyState, Card, CardBody, UiField, UiChoice, UiInput, UiSelect, UiCheckbox, UiRadio, Button, FormsModule],
  template: `
    <lib-page-header
      [breadcrumbs]="[{ label: t('home'), link: '/' }, { label: t('channels'), link: '/communication/channels' }, { label: title() }]"
      [title]="title()"
    />

    @if (loadFailure()) {
      <lib-empty-state
        [title]="t('detail.loadError')"
        [description]="loadErrorLine()"
        icon="circle-alert"
        color="warning"
        [actionLabel]="t('retry')"
        (action)="retryLoad()"
      />
    } @else {
      <form uiCard class="max-w-2xl" (submit)="save($event)">
        <div uiCardBody class="grid gap-5">
          @if (!id()) {
            <ui-field [label]="t('form.level')" required [hint]="t('form.levelHint')">
              <select uiSelect id="scope" name="scope" [ngModel]="scope()" (ngModelChange)="setScope($event)">
                @for (s of scopes(); track s) {
                  <option [value]="s">{{ scopeLabel(s) }}</option>
                }
              </select>
            </ui-field>

            @if (scope() !== 'ORGANIZATION') {
              <ui-field [label]="scopeLabel(scope())" required>
                <select uiSelect id="target" name="target" [ngModel]="targetId()" (ngModelChange)="targetId.set($event)" [disabled]="targets.isLoading()">
                  <option value="" disabled>{{ targets.isLoading() ? t('form.loadingOption') : t('form.select') }}</option>
                  @for (target of targetList(); track target.id) {
                    <option [value]="target.id">{{ target.name }}{{ target.context ? ' · ' + target.context : '' }}</option>
                  }
                </select>
              </ui-field>
              @if (targets.error()) {
                <div class="flex flex-wrap items-center gap-2">
                  <p class="text-sm text-error" role="alert">{{ targetsErrorLine() }}</p>
                  <button uiButton variant="ghost" size="sm" type="button" (click)="targets.reload()">{{ t('retry') }}</button>
                </div>
              }
            }
          }

          <ui-field [label]="t('form.name')" required>
            <input uiInput id="name" name="name" maxlength="120" [ngModel]="name()" (ngModelChange)="onName($event)" />
          </ui-field>

          <ui-field [label]="t('form.description')" optional>
            <textarea uiInput id="description" name="description" rows="2" maxlength="1000" [ngModel]="description()" (ngModelChange)="description.set($event)"></textarea>
          </ui-field>

          <fieldset class="grid gap-3">
            <legend class="type-label text-ink-strong mb-1">{{ t('form.audience') }}</legend>
            <ui-choice [label]="t('form.students')">
              <input uiCheckbox type="checkbox" id="aud-students" name="audStudents" [ngModel]="audienceStudents()" (ngModelChange)="audienceStudents.set($event)" />
            </ui-choice>
            <ui-choice [label]="t('form.parents')" [hint]="t('form.parentsHint')">
              <input uiCheckbox type="checkbox" id="aud-parents" name="audParents" [ngModel]="audienceParents()" (ngModelChange)="audienceParents.set($event)" />
            </ui-choice>
          </fieldset>

          <fieldset class="grid gap-3">
            <legend class="type-label text-ink-strong mb-1">{{ t('form.replies') }}</legend>
            <ui-choice [label]="t('form.studentsCanReply')">
              <input uiCheckbox type="checkbox" id="reply-students" name="replyStudents" [disabled]="!audienceStudents()" [ngModel]="studentsCanReply() && audienceStudents()" (ngModelChange)="studentsCanReply.set($event)" />
            </ui-choice>
            <ui-choice [label]="t('form.parentsCanReply')">
              <input uiCheckbox type="checkbox" id="reply-parents" name="replyParents" [disabled]="!audienceParents()" [ngModel]="parentsCanReply() && audienceParents()" (ngModelChange)="parentsCanReply.set($event)" />
            </ui-choice>
          </fieldset>

          @if (anyReplies()) {
            <fieldset class="grid gap-3">
              <legend class="type-label text-ink-strong mb-1">{{ t('form.visibility') }}</legend>
              <ui-choice [label]="t('form.private')" [hint]="t('form.privateHint')">
                <input uiRadio type="radio" id="vis-private" name="visibility" value="PRIVATE" [ngModel]="visibility()" (ngModelChange)="visibility.set($event)" />
              </ui-choice>
              <ui-choice [label]="t('form.public')" [hint]="t('form.publicHint')">
                <input uiRadio type="radio" id="vis-public" name="visibility" value="PUBLIC" [ngModel]="visibility()" (ngModelChange)="visibility.set($event)" />
              </ui-choice>
            </fieldset>
          }

          @if (errorLine(); as line) {
            <p class="text-sm text-error" role="alert">{{ line }}</p>
          }

          <div class="flex flex-wrap justify-end gap-2">
            @if (id()) {
              <button uiButton variant="ghost" type="button" (click)="toggleArchive()" [disabled]="saving()">
                {{ archived() ? t('form.reopen') : t('form.archive') }}
              </button>
            }
            <button uiButton variant="secondary" type="button" (click)="cancel()">{{ t('cancel') }}</button>
            <button uiButton variant="primary" type="submit" [disabled]="!valid() || saving()" [loading]="saving()">
              {{ id() ? t('form.save') : t('form.create') }}
            </button>
          </div>
        </div>
      </form>
    }
  `,
})
export default class ChannelForm {
  #api = inject(CommunicationApi);
  #auth = inject(Auth);
  #store = inject(Store);
  #router = inject(Router);
  #route = inject(ActivatedRoute);
  #toast = inject(Toast);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(CHANNELS_TEXTS);

  /** Route param on /communication/channels/:id/edit. */
  readonly id = input<string>();

  readonly scopes = computed<ChannelScopeKey[]>(() =>
    // COM-003 BR .10: ASSIGNMENT channels come only with their assignment.
    this.#auth.isTeacher() ? TEACHER_SCOPES : [...CREATABLE_CHANNEL_SCOPES],
  );

  readonly scope = signal<ChannelScopeKey>('COURSE');
  readonly targetId = signal('');
  readonly name = signal('');
  readonly description = signal('');
  readonly audienceStudents = signal(true);
  readonly audienceParents = signal(true);
  readonly studentsCanReply = signal(false);
  readonly parentsCanReply = signal(false);
  readonly visibility = signal<ChannelReplyVisibilityKey>('PRIVATE');
  readonly archived = signal(false);
  readonly saving = signal(false);
  readonly error = signal<ShownError | null>(null);
  protected readonly errorLine = computed(() => {
    const error = this.error();
    return error && shownError(error, this.#i18n);
  });
  /** Why the channel to edit couldn't be loaded; the form is not shown, since saving it would blank it. */
  protected readonly loadFailure = signal<unknown>(null);
  protected readonly loadErrorLine = loadErrorText(
    () => this.loadFailure(),
    this.#i18n.language,
    () => this.t('checkConnection'),
  );

  readonly title = computed(() => (this.id() ? this.t('form.editTitle') : this.t('newChannel')));
  readonly anyReplies = computed(
    () => (this.audienceStudents() && this.studentsCanReply()) || (this.audienceParents() && this.parentsCanReply()),
  );
  readonly valid = computed(
    () =>
      !!this.name().trim() &&
      (this.audienceStudents() || this.audienceParents()) &&
      (!!this.id() || this.scope() === 'ORGANIZATION' || !!this.targetId()),
  );

  readonly targets = resource({
    params: () => (this.id() || this.scope() === 'ORGANIZATION' ? undefined : { scope: this.scope(), school: this.#store.currentSchool()?.id }),
    loader: ({ params }): Promise<ChannelTarget[]> => this.#api.targets(params.scope, params.school),
  });

  /** `value()` throws once the load has failed. */
  protected readonly targetList = computed(() => (this.targets.hasValue() ? this.targets.value() : undefined) ?? []);
  protected readonly targetsErrorLine = loadErrorText(
    () => this.targets.error(),
    this.#i18n.language,
    () => this.t('form.targetsError'),
  );

  constructor() {
    const query = this.#route.snapshot.queryParamMap;
    const presetScope = query.get('scope') as ChannelScopeKey | null;
    if (presetScope && (CREATABLE_CHANNEL_SCOPES as readonly string[]).includes(presetScope)) this.scope.set(presetScope);
    if (query.get('targetId')) this.targetId.set(query.get('targetId') ?? '');

    // A teacher only has course and group levels.
    effect(() => {
      if (!this.id() && !this.scopes().includes(this.scope())) this.scope.set(this.scopes()[0]);
    });
    // Default the name to the target's, until the user types one.
    effect(() => {
      const target = this.targetList().find((t) => t.id === this.targetId());
      if (target && !this.#nameTouched) this.name.set(target.name);
    });
    // Editing: load the current settings.
    effect(() => {
      const id = this.id();
      if (id) void this.#load(id);
    });
  }

  #nameTouched = false;

  protected scopeLabel(scope: ChannelScopeKey) {
    return this.t(`scope.${scope}`);
  }

  /** Typing a name stops the target's name from replacing it. */
  onName(value: string) {
    this.name.set(value);
    this.#nameTouched = true;
  }

  setScope(scope: ChannelScopeKey) {
    this.scope.set(scope);
    this.targetId.set('');
  }

  protected retryLoad() {
    const id = this.id();
    if (id) void this.#load(id);
  }

  async #load(id: string) {
    this.loadFailure.set(null);
    try {
      const c = await this.#api.channel(id);
      this.#nameTouched = true;
      this.scope.set(c.scope);
      this.name.set(c.name);
      this.description.set(c.description);
      this.audienceStudents.set(c.audienceStudents);
      this.audienceParents.set(c.audienceParents);
      this.studentsCanReply.set(c.studentsCanReply);
      this.parentsCanReply.set(c.parentsCanReply);
      this.visibility.set(c.replyVisibility);
      this.archived.set(c.archived);
    } catch (e) {
      this.loadFailure.set(e);
    }
  }

  async save(event: Event) {
    event.preventDefault();
    if (!this.valid() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const settings = {
      name: this.name().trim(),
      description: this.description().trim(),
      audienceStudents: this.audienceStudents(),
      audienceParents: this.audienceParents(),
      studentsCanReply: this.audienceStudents() && this.studentsCanReply(),
      parentsCanReply: this.audienceParents() && this.parentsCanReply(),
      replyVisibility: this.visibility(),
    };
    const language = this.#i18n.language();
    try {
      const id = this.id();
      const saved = id
        ? await this.#api.updateChannel(id, settings)
        : await this.#api.createChannel({
            ...settings,
            scope: this.scope(),
            ...(this.scope() === 'ORGANIZATION' ? {} : { targetId: this.targetId() }),
          });
      this.#toast.showSuccess(id ? this.t('form.updated') : this.t('form.created'));
      this.#router.navigate(['/communication/channels', saved.id]);
    } catch (e) {
      this.error.set(actionError(e, language));
    } finally {
      this.saving.set(false);
    }
  }

  async toggleArchive() {
    const id = this.id();
    if (!id) return;
    this.saving.set(true);
    const language = this.#i18n.language();
    try {
      const saved = await this.#api.updateChannel(id, { archived: !this.archived() });
      this.archived.set(saved.archived);
      this.#toast.showSuccess(saved.archived ? this.t('form.archivedToast') : this.t('form.reopenedToast'));
    } catch (e) {
      this.error.set(actionError(e, language));
    } finally {
      this.saving.set(false);
    }
  }

  cancel() {
    const id = this.id();
    this.#router.navigate(id ? ['/communication/channels', id] : ['/communication/channels']);
  }
}

/** The API's reason or our Spanish fallback, for screens not translated yet (LOC-001: `action-error.ts` follows the language). */
export function errorMessage(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    const message = (e.error as { message?: string | string[] } | null)?.message;
    if (Array.isArray(message)) return message[0];
    if (message) return message;
  }
  return 'Algo salió mal. Inténtalo de nuevo.';
}
