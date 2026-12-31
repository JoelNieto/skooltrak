import {
  Alert,
  Avatar,
  avatarColor,
  Button,
  childColor,
  Chip,
  Icon,
  MentionTrigger,
  OptionGroup,
  OptionRow,
  Sheet,
  SheetFooter,
  Spinner,
  StepDisclosure,
  StepState,
  UiInput,
} from '#/ui';
import { DirectInboxSchool, DirectRecipient, DirectTeacher } from '@/shared';
import { NgTemplateOutlet } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  resource,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ParentContext } from '../parent/parent-context.service';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { actionError, isRefusal } from './action-error';
import { injectAssignmentMentions } from './assignment-mention-source';
import { CommunicationApi } from './communication-api';
import { crestFace, personFace, studentFace } from './direct-faces';
import { DIRECT_TEXTS } from './i18n/direct.texts';

/** `GET /api/v1/home/parent/children` (HOM-001 FR .18): the parent's linked children. */
type ParentChildren = { defaultStudentId: string | null; children: { studentId: string; name: string }[] };

/** What was typed for one recipient (Q1): kept by the page until it is left. */
export interface NewMessageDraft {
  body: string;
  subject: string;
  categoryId: string;
}
export type NewMessageDrafts = Map<string, NewMessageDraft>;

/** Who the message goes to: a teacher or the school (parents), or a guardian about a student (staff). */
type NewRecipient =
  | { kind: 'teacher'; userId: string }
  | { kind: 'school'; schoolId: string }
  | { kind: 'guardian'; userId: string; studentId: string };

type StepKey = 'child' | 'to' | 'message';

/** BR .1–.4, Q1: the draft's key, by recipient (and the child it is about). */
export function draftKey(pick: NewRecipient, childId: string | null): string {
  if (pick.kind === 'teacher') return `teacher:${pick.userId}:${childId ?? ''}`;
  if (pick.kind === 'school') return `school:${pick.schoolId}:${childId ?? ''}`;
  return `guardian:${pick.userId}:${pick.studentId}`;
}

/**
 * COM-006 FR .10, .11: *Nuevo mensaje* as a dialog (`ui-sheet`, wide) with folding steps.
 *
 * - Parent: *¿Sobre quién?* (only with more than one child), *¿A quién?* (the school, then the child's
 *   teachers) and *Mensaje* (with *Categoría* and *Asunto* for the school).
 * - Staff: *¿A quién?* (a search of students and their guardians) and *Mensaje*.
 * - Sending starts or reopens the conversation as before, closes the dialog and reports its id (`sent`);
 *   a failure stays in the dialog.
 * - Q1: closing with something typed keeps it in `drafts` (owned by the page) under the recipient's key;
 *   picking that recipient again restores it; a successful send clears it. No confirmation.
 */
@Component({
  selector: 'app-direct-new-message',
  imports: [
    Alert,
    Avatar,
    Button,
    Chip,
    FormsModule,
    Icon,
    MentionTrigger,
    NgTemplateOutlet,
    OptionGroup,
    OptionRow,
    Sheet,
    SheetFooter,
    Spinner,
    StepDisclosure,
    UiInput,
  ],
  template: `
    <ui-sheet [title]="t('newMessage')" size="fit" width="wide" [(open)]="open" (closed)="onClosed()">
      @if (open()) {
        <form
          id="direct-new-message-form"
          class="grid gap-3 px-4 pb-4"
          [attr.data-testid]="role() === 'parent' ? 'parent-new-message' : 'staff-new-message'"
          (submit)="send($event)"
        >
          @if (role() === 'parent') {
            @if (children().length > 1) {
              <ui-step-disclosure
                [number]="1"
                [title]="t('compose.aboutWhom')"
                [state]="stateOf('child')"
                [summary]="childName()"
                (toggled)="go('child')"
              >
                @if (childId(); as selected) {
                  <ui-avatar uiStepLead [name]="childName() ?? ''" [color]="childAvatar(selected)" [size]="20" />
                }
                <div role="group" [attr.aria-label]="t('compose.child')" class="flex flex-wrap gap-2">
                  @for (ch of children(); track ch.studentId; let i = $index) {
                    <button
                      uiChip
                      class="min-h-11"
                      [pressed]="ch.studentId === childId()"
                      (click)="chooseChild(ch.studentId)"
                    >
                      <ui-avatar
                        class="[--ui-avatar-size:1.5rem]"
                        [name]="ch.name"
                        [color]="childAvatar(ch.studentId)"
                        [size]="32"
                      />
                      {{ ch.name }}
                    </button>
                  }
                </div>
              </ui-step-disclosure>
            }
            <ui-step-disclosure
              [number]="toNumber()"
              [title]="t('compose.toWhom')"
              [state]="stateOf('to')"
              [summary]="recipientName()"
              (toggled)="go('to')"
            >
              @if (recipientFace(); as face) {
                <ui-avatar
                  uiStepLead
                  [name]="face.name"
                  [src]="face.src"
                  [color]="face.color"
                  [shape]="face.shape"
                  [size]="20"
                />
              }
              @if (childrenRes.isLoading() || teachers.isLoading() || inboxSchools.isLoading()) {
                <div class="flex justify-center py-4"><span uiSpinner size="sm"></span></div>
              } @else if (childrenRes.error()) {
                <ng-container
                  [ngTemplateOutlet]="loadFailed"
                  [ngTemplateOutletContext]="{ line: childrenError(), retry: reloadChildren }"
                />
              } @else if (!childId()) {
                <p class="text-sm text-ink-muted">{{ t('compose.noChildren') }}</p>
              } @else if (teachersRefused()) {
                <p class="text-sm text-ink-muted">{{ t('compose.teachersRefused') }}</p>
              } @else if (teachers.error()) {
                <ng-container
                  [ngTemplateOutlet]="loadFailed"
                  [ngTemplateOutletContext]="{ line: teachersError(), retry: reloadTeachers }"
                />
              } @else {
                @if (inboxSchools.error()) {
                  <ng-container
                    [ngTemplateOutlet]="loadFailed"
                    [ngTemplateOutletContext]="{ line: schoolsError(), retry: reloadSchools }"
                  />
                }
                <!-- COM-004 FR .7: the school's inbox, for general questions (BR .4: only once it has a handler). -->
                @if (schools().length) {
                  <p id="new-message-school" class="pb-1 text-xs font-semibold text-ink-muted">{{ t('compose.school') }}</p>
                  <div uiOptionGroup aria-labelledby="new-message-school" class="-mx-4">
                    @for (sch of schools(); track sch.id) {
                      <ui-option-row
                        mode="radio"
                        [title]="t('compose.schoolStaffOf', { school: sch.name })"
                        [subtitle]="t('compose.schoolTopics')"
                        [selected]="isSchool(sch.id)"
                        (click)="pickSchool(sch)"
                      >
                        @let crest = crestOf(sch);
                        <ui-avatar
                          uiOptionLead
                          shape="square"
                          [name]="crest.name"
                          [src]="crest.src"
                          [color]="crest.color"
                          [size]="44"
                        />
                      </ui-option-row>
                    }
                  </div>
                }
                <p id="new-message-teachers" class="pt-2 pb-1 text-xs font-semibold text-ink-muted">
                  {{ teachersHeading() }}
                </p>
                <div uiOptionGroup aria-labelledby="new-message-teachers" class="-mx-4">
                  @for (tc of teacherList(); track tc.userId) {
                    <ui-option-row
                      mode="radio"
                      [title]="tc.name"
                      [subtitle]="teachesOf(tc)"
                      [detail]="tc.officeHours ? t('compose.attendsDetail', { hours: tc.officeHours }) : undefined"
                      [selected]="isTeacher(tc.userId)"
                      (click)="pickTeacher(tc)"
                    >
                      <ui-avatar
                        uiOptionLead
                        [name]="tc.name"
                        [src]="tc.imageUrl ?? undefined"
                        [color]="teacherColor(tc)"
                        [size]="44"
                      />
                    </ui-option-row>
                  } @empty {
                    <p class="px-4 text-sm text-ink-muted">{{ t('compose.noTeachers') }}</p>
                  }
                </div>
              }
            </ui-step-disclosure>
            <ui-step-disclosure
              [number]="messageNumber()"
              [title]="t('compose.message')"
              [state]="stateOf('message')"
              (toggled)="go('message')"
            >
              <ng-container [ngTemplateOutlet]="messageFields" />
            </ui-step-disclosure>
          } @else {
            <ui-step-disclosure
              [number]="1"
              [title]="t('compose.toWhom')"
              [state]="stateOf('to')"
              [summary]="recipientName()"
              (toggled)="go('to')"
            >
              @if (recipientFace(); as face) {
                <ui-avatar
                  uiStepLead
                  [name]="face.name"
                  [src]="face.src"
                  [color]="face.color"
                  [shape]="face.shape"
                  [size]="20"
                />
              }
              <input
                uiInput
                type="search"
                class="w-full"
                [attr.aria-label]="t('compose.searchLabel')"
                [placeholder]="t('compose.searchPlaceholder')"
                autocomplete="off"
                [ngModel]="query()"
                (ngModelChange)="query.set($event)"
                name="query"
              />
              @if (recipients.isLoading()) {
                <div class="flex justify-center py-4"><span uiSpinner size="sm"></span></div>
              } @else if (recipients.error()) {
                <div class="mt-2">
                  <ng-container
                    [ngTemplateOutlet]="loadFailed"
                    [ngTemplateOutletContext]="{ line: recipientsError(), retry: reloadRecipients }"
                  />
                </div>
              } @else {
                <ul class="mt-2 grid gap-2">
                  @for (r of recipientList(); track r.student.id) {
                    <li class="rounded-lg border border-line py-2">
                      <div class="flex items-center gap-2 px-4 pb-1">
                        @let sf = studentOf(r);
                        <ui-avatar [name]="sf.name" [src]="sf.src" [color]="sf.color" [size]="32" />
                        <p
                          class="min-w-0 text-sm font-semibold wrap-anywhere text-ink-strong"
                          [id]="'new-message-student-' + r.student.id"
                        >
                          {{ r.student.name }}
                          @if (r.student.group) {
                            <span class="font-normal text-ink-muted"> · {{ r.student.group }}</span>
                          }
                        </p>
                      </div>
                      <div uiOptionGroup [attr.aria-labelledby]="'new-message-student-' + r.student.id">
                        @for (p of r.parents; track p.id) {
                          @let pf = guardianFace(p);
                          <ui-option-row
                            mode="radio"
                            [title]="p.name"
                            [selected]="isGuardian(p.id, r.student.id)"
                            (click)="pickGuardian(p.id, r)"
                          >
                            <ui-avatar uiOptionLead [name]="pf.name" [src]="pf.src" [color]="pf.color" [size]="44" />
                          </ui-option-row>
                        }
                      </div>
                    </li>
                  } @empty {
                    <li class="text-sm text-ink-muted">{{ t('compose.noGuardians') }}</li>
                  }
                </ul>
              }
            </ui-step-disclosure>
            <ui-step-disclosure [number]="2" [title]="t('compose.message')" [state]="stateOf('message')" (toggled)="go('message')">
              <ng-container [ngTemplateOutlet]="messageFields" />
            </ui-step-disclosure>
          }
          @if (error(); as message) {
            <div uiAlert tone="danger" role="alert" data-testid="new-message-error">{{ message }}</div>
          }
        </form>
      }
      <div uiSheetFooter class="grid gap-3">
        @if (footerNote(); as note) {
          <p class="text-sm text-ink-muted" data-testid="new-message-note">{{ note }}</p>
        }
        <div class="flex justify-end gap-2">
          <button uiButton variant="ghost" type="button" (click)="open.set(false)">{{ t('cancel') }}</button>
          <button
            uiButton
            variant="primary"
            type="submit"
            form="direct-new-message-form"
            data-testid="new-message-send"
            [loading]="sending()"
            [disabled]="!canSend() || sending()"
          >
            <ui-icon name="send" /> {{ t('compose.send') }}
          </button>
        </div>
      </div>
    </ui-sheet>

    <ng-template #messageFields>
      <div class="grid gap-2">
        @if (pick()?.kind === 'school') {
          <!-- COM-004 FR .7: the category is required. -->
          <p id="new-message-category" class="text-sm font-medium text-ink-strong">{{ t('compose.category') }}</p>
          <div uiOptionGroup aria-labelledby="new-message-category" class="flex flex-wrap gap-2">
            @for (k of schoolCategories(); track k.id) {
              <button uiChip radio size="sm" [pressed]="categoryId() === k.id" (click)="categoryId.set(k.id)">
                {{ k.name }}
              </button>
            }
          </div>
          <input
            uiInput
            name="subject"
            [attr.aria-label]="t('compose.subject')"
            [placeholder]="t('compose.subjectPlaceholder')"
            maxlength="120"
            [ngModel]="subject()"
            (ngModelChange)="subject.set($event)"
          />
        }
        @if (teacherHours(); as hours) {
          <p class="flex items-center gap-1 text-sm text-ink-muted" data-testid="new-message-hours">
            <ui-icon name="clock" /> {{ t('compose.attends', { hours }) }}
          </p>
        }
        <textarea
          #body
          uiInput
          rows="5"
          name="body"
          [attr.aria-label]="t('compose.message')"
          [placeholder]="t('compose.bodyPlaceholder')"
          [uiMentionTrigger]="mentions()"
          [ngModel]="draft()"
          (ngModelChange)="draft.set($event)"
        ></textarea>
        @if (mentions(); as source) {
          <p class="text-xs text-ink-muted">{{ source.hint }}</p>
        }
      </div>
    </ng-template>

    <ng-template #loadFailed let-line="line" let-retry="retry">
      <div class="flex flex-wrap items-center gap-2">
        <p class="text-sm text-error" role="alert">{{ line }}</p>
        <button uiButton variant="ghost" size="sm" type="button" (click)="retry()">{{ t('retry') }}</button>
      </div>
    </ng-template>
  `,
})
export class DirectNewMessageDialog {
  readonly #api = inject(CommunicationApi);
  readonly #ctx = inject(ParentContext);
  readonly #injector = inject(Injector);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(DIRECT_TEXTS);

  readonly open = model(false);
  /** Parents write to teachers and the school; staff to guardians. */
  readonly role = input.required<'parent' | 'staff'>();
  /** The page's drafts, by recipient (Q1). */
  readonly drafts = input.required<NewMessageDrafts>();
  /** The conversation was started or reopened with the first message; the dialog is closing. */
  readonly sent = output<string>();

  protected readonly bodyField = viewChild<ElementRef<HTMLTextAreaElement>>('body');
  /** *Consejero/a de …* first, then the courses the teacher teaches the child. */
  protected teachesOf(teacher: DirectTeacher): string {
    const homeroom = teacher.homeroomOf ? this.t('compose.homeroomOf', { group: teacher.homeroomOf }) : null;
    return [homeroom, ...teacher.courses].filter(Boolean).join(' · ');
  }
  protected readonly crestOf = (s: DirectInboxSchool) => crestFace(s);
  protected readonly guardianFace = personFace;
  protected readonly studentOf = (r: DirectRecipient) => studentFace(r.student);

  // ── What the parent chose ──
  readonly childrenRes = httpResource<ParentChildren>(() =>
    this.role() === 'parent' && this.open() ? '/api/v1/home/parent/children' : undefined,
  );
  /** `value()` throws once a load has failed, so everything reads through `hasValue()`. */
  readonly #childrenData = computed(() => (this.childrenRes.hasValue() ? this.childrenRes.value() : undefined));
  readonly children = computed(() => this.#childrenData()?.children ?? []);
  protected readonly childrenError = loadErrorText(
    () => this.childrenRes.error(),
    this.#i18n.language,
    () => this.t('compose.childrenError'),
  );
  protected readonly reloadChildren = () => this.childrenRes.reload();
  readonly #chosenChild = signal<string | null>(null);
  /** The chosen child, else the shared switcher's child, else the parent home's default. */
  readonly childId = computed(() => {
    const list = this.children();
    const has = (id: string | null | undefined) => !!id && list.some((c) => c.studentId === id);
    const chosen = this.#chosenChild();
    if (has(chosen)) return chosen;
    const ctx = this.#ctx.selectedChild()?.studentId;
    if (has(ctx)) return ctx as string;
    return this.#childrenData()?.defaultStudentId ?? list[0]?.studentId ?? null;
  });
  protected readonly childName = computed(
    () => this.children().find((c) => c.studentId === this.childId())?.name ?? null,
  );
  /** With several children the step *¿Sobre quién?* stays open until one is chosen. */
  readonly #childConfirmed = signal(false);

  readonly teachers = resource({
    params: () => {
      const studentId = this.role() === 'parent' && this.open() ? this.childId() : null;
      return studentId ? { studentId } : undefined;
    },
    loader: ({ params }): Promise<DirectTeacher[]> => this.#api.directTeachers(params.studentId),
  });
  readonly inboxSchools = resource({
    params: () => {
      const studentId = this.role() === 'parent' && this.open() ? this.childId() : null;
      return studentId ? { studentId } : undefined;
    },
    loader: ({ params }): Promise<DirectInboxSchool[]> => this.#api.inboxSchools(params.studentId),
  });
  protected readonly teacherList = computed(() => (this.teachers.hasValue() ? this.teachers.value() : []) ?? []);
  protected readonly schools = computed(() => (this.inboxSchools.hasValue() ? this.inboxSchools.value() : []) ?? []);
  protected readonly teachersRefused = computed(() => isRefusal(this.teachers.error()));
  protected readonly teachersError = loadErrorText(
    () => this.teachers.error(),
    this.#i18n.language,
    () => this.t('compose.teachersError'),
  );
  protected readonly schoolsError = loadErrorText(
    () => this.inboxSchools.error(),
    this.#i18n.language,
    () => this.t('compose.schoolError'),
  );
  protected readonly reloadTeachers = () => this.teachers.reload();
  protected readonly reloadSchools = () => this.inboxSchools.reload();
  /** COM-004 FR .7: the school's active categories; the parent picks one. */
  readonly schoolCategories = computed(() => this.schools()[0]?.categories ?? []);
  protected readonly teachersHeading = computed(() => {
    const group = this.teacherList().find((t) => t.homeroomOf)?.homeroomOf;
    return group ? this.t('compose.teachersOfGroup', { group }) : this.t('compose.teachers');
  });

  // ── What staff chose ──
  readonly query = signal('');
  readonly recipients = resource({
    params: () => (this.role() === 'staff' && this.open() ? { q: this.query().trim() } : undefined),
    loader: async ({ params, abortSignal }): Promise<DirectRecipient[]> => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (abortSignal.aborted) return [];
      return this.#api.recipients(params.q);
    },
  });
  protected readonly recipientList = computed(() => (this.recipients.hasValue() ? this.recipients.value() : []) ?? []);
  protected readonly recipientsError = loadErrorText(
    () => this.recipients.error(),
    this.#i18n.language,
    () => this.t('compose.searchError'),
  );
  protected readonly reloadRecipients = () => this.recipients.reload();
  /** The guardian's student, for the summary and the mentions. */
  readonly #staffStudent = signal<DirectRecipient | null>(null);
  readonly #staffGuardian = signal<{ id: string; name: string; face: ReturnType<typeof personFace> } | null>(null);

  // ── The pick, its fields and the steps ──
  readonly pick = signal<NewRecipient | null>(null);
  /** The pick's draft key, fixed when it was chosen: the child resolves to nothing once the dialog is closed. */
  #pickKey: string | null = null;
  readonly draft = signal('');
  readonly subject = signal('');
  readonly categoryId = signal('');
  readonly sending = signal(false);
  readonly #failure = signal<ShownError | null>(null);
  readonly error = computed(() => {
    const failure = this.#failure();
    return failure ? shownError(failure, this.#i18n) : null;
  });
  readonly step = signal<StepKey>('to');

  protected readonly mentions = injectAssignmentMentions(() => ({
    studentId: this.role() === 'parent' ? this.childId() : this.#staffStudent()?.student.id,
    schoolId: this.role() === 'parent' ? this.schools()[0]?.id : undefined,
  }));

  readonly #selectedTeacher = computed(() => {
    const p = this.pick();
    return p?.kind === 'teacher' ? (this.teacherList().find((t) => t.userId === p.userId) ?? null) : null;
  });
  readonly #selectedSchool = computed(() => {
    const p = this.pick();
    return p?.kind === 'school' ? (this.schools().find((s) => s.id === p.schoolId) ?? null) : null;
  });
  protected readonly teacherHours = computed(() => this.#selectedTeacher()?.officeHours ?? null);

  protected readonly recipientName = computed(() => {
    const p = this.pick();
    if (!p) return null;
    if (p.kind === 'teacher') return this.#selectedTeacher()?.name ?? null;
    if (p.kind === 'school') {
      const school = this.#selectedSchool();
      return school ? this.t('compose.schoolStaffOf', { school: school.name }) : null;
    }
    const g = this.#staffGuardian();
    const s = this.#staffStudent();
    return g && s ? `${g.name} · ${s.student.name}` : null;
  });
  protected readonly recipientFace = computed(() => {
    const p = this.pick();
    if (!p) return null;
    if (p.kind === 'teacher') {
      const t = this.#selectedTeacher();
      return t
        ? {
            name: t.name,
            src: t.imageUrl ?? undefined,
            color: avatarColor(t.color, t.userId),
            shape: 'circle' as const,
          }
        : null;
    }
    if (p.kind === 'school') {
      const s = this.#selectedSchool();
      return s ? crestFace(s) : null;
    }
    return this.#staffGuardian()?.face ?? null;
  });

  protected readonly toNumber = computed(() => (this.children().length > 1 ? 2 : 1));
  protected readonly messageNumber = computed(() => this.toNumber() + 1);

  /** Steps in order, for the parent (the first only with several children) and for staff. */
  readonly #order = computed<StepKey[]>(() =>
    this.role() === 'staff'
      ? ['to', 'message']
      : this.children().length > 1
        ? ['child', 'to', 'message']
        : ['to', 'message'],
  );
  #completed(key: StepKey): boolean {
    if (key === 'child') return this.#childConfirmed();
    if (key === 'to') return !!this.pick();
    return false;
  }
  /** open for the current step; done once complete; pending when everything before it is complete; else disabled. */
  stateOf(key: StepKey): StepState {
    if (this.step() === key) return 'open';
    if (this.#completed(key)) return 'done';
    const before = this.#order().slice(0, this.#order().indexOf(key));
    return before.every((k) => this.#completed(k)) ? 'pending' : 'disabled';
  }

  readonly canSend = computed(() => {
    const p = this.pick();
    if (!p || !this.draft().trim()) return false;
    if (p.kind !== 'school') return true;
    const subject = this.subject().trim();
    return !!this.categoryId() && subject.length >= 3 && subject.length <= 120;
  });

  /** What to expect, under the steps. */
  protected readonly footerNote = computed(() => {
    const p = this.pick();
    if (!p) return null;
    if (p.kind === 'school') return this.t('compose.noteSchool');
    if (p.kind === 'teacher') return this.t('compose.noteTeacher', { name: this.childName() ?? '' });
    return this.t('compose.noteGuardian', { name: this.#staffStudent()?.student.name ?? '' });
  });

  constructor() {
    // Each time the dialog opens it starts fresh: the first step open, nothing chosen.
    effect(() => {
      if (this.open()) untracked(() => this.#reset());
    });
    // Without a choice to make, the first step is the recipient.
    effect(() => {
      if (this.open() && this.role() === 'parent' && this.children().length > 1 && !this.#childConfirmed()) {
        untracked(() => this.step.set('child'));
      }
    });
  }

  #reset(): void {
    this.pick.set(null);
    this.#pickKey = null;
    this.draft.set('');
    this.subject.set('');
    this.categoryId.set('');
    this.#failure.set(null);
    this.query.set('');
    this.#chosenChild.set(null);
    this.#childConfirmed.set(false);
    this.#staffStudent.set(null);
    this.#staffGuardian.set(null);
    this.step.set('to');
  }

  protected childAvatar(studentId: string) {
    return childColor(
      Math.max(
        0,
        this.children().findIndex((c) => c.studentId === studentId),
      ),
    );
  }
  protected teacherColor(t: DirectTeacher) {
    return avatarColor(t.color, t.userId);
  }
  protected isSchool(id: string): boolean {
    const p = this.pick();
    return p?.kind === 'school' && p.schoolId === id;
  }
  protected isTeacher(userId: string): boolean {
    const p = this.pick();
    return p?.kind === 'teacher' && p.userId === userId;
  }
  protected isGuardian(userId: string, studentId: string): boolean {
    const p = this.pick();
    return p?.kind === 'guardian' && p.userId === userId && p.studentId === studentId;
  }

  go(key: StepKey): void {
    this.step.set(key);
  }

  /** FR .10: choosing the child folds the first step; a changed child clears the recipient (keeping its draft). */
  chooseChild(studentId: string): void {
    if (studentId !== this.childId()) {
      this.#stash();
      this.pick.set(null);
      this.#pickKey = null;
      this.#clearFields();
      this.#chosenChild.set(studentId);
    }
    this.#childConfirmed.set(true);
    this.step.set('to');
  }

  pickTeacher(t: DirectTeacher): void {
    this.#choose({ kind: 'teacher', userId: t.userId });
  }
  pickSchool(s: DirectInboxSchool): void {
    this.#choose({ kind: 'school', schoolId: s.id });
  }
  pickGuardian(userId: string, r: DirectRecipient): void {
    const guardian = r.parents.find((p) => p.id === userId);
    if (!guardian) return;
    this.#staffStudent.set(r);
    this.#staffGuardian.set({ id: guardian.id, name: guardian.name, face: personFace(guardian) });
    this.#choose({ kind: 'guardian', userId, studentId: r.student.id });
  }

  /** The recipient is chosen: the previous one's draft is stashed, this one's restored, and the message step opens. */
  #choose(next: NewRecipient): void {
    const key = draftKey(next, this.childId());
    if (this.pick() && this.#pickKey === key) {
      this.step.set('message');
      return;
    }
    this.#stash();
    this.#clearFields();
    const saved = this.drafts().get(key);
    if (saved) {
      this.draft.set(saved.body);
      this.subject.set(saved.subject);
      this.categoryId.set(saved.categoryId);
    }
    this.pick.set(next);
    this.#pickKey = key;
    this.#failure.set(null);
    this.step.set('message');
    afterNextRender(() => this.bodyField()?.nativeElement.focus(), { injector: this.#injector });
  }

  #clearFields(): void {
    this.draft.set('');
    this.subject.set('');
    this.categoryId.set('');
  }

  /** Q1: what was typed for the current recipient waits in `drafts`; an empty form leaves nothing. */
  #stash(): void {
    const key = this.pick() ? this.#pickKey : null;
    if (!key) return;
    const draft: NewMessageDraft = { body: this.draft(), subject: this.subject(), categoryId: this.categoryId() };
    if (draft.body.trim() || draft.subject.trim()) this.drafts().set(key, draft);
    else this.drafts().delete(key);
  }

  protected onClosed(): void {
    this.#stash();
  }

  async send(event: Event): Promise<void> {
    event.preventDefault();
    const p = this.pick();
    if (!p || !this.canSend() || this.sending()) return;
    const body = this.draft().trim();
    const studentId = this.childId();
    this.sending.set(true);
    this.#failure.set(null);
    const language = this.#i18n.language();
    try {
      let conversation;
      if (p.kind === 'school') {
        conversation = await this.#api.startInbox(studentId as string, this.categoryId(), this.subject().trim(), body);
      } else if (p.kind === 'teacher') {
        conversation = await this.#api.startTeacherDirect(p.userId, studentId as string, body);
      } else {
        conversation = await this.#api.startDirect(p.userId, p.studentId, body);
      }
      if (this.#pickKey) this.drafts().delete(this.#pickKey);
      this.#clearFields();
      this.pick.set(null);
      this.#pickKey = null;
      this.open.set(false);
      this.sent.emit(conversation.id);
    } catch (e) {
      this.#failure.set(actionError(e, language));
    } finally {
      this.sending.set(false);
    }
  }
}
