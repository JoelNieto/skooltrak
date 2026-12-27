import {
  Alert,
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  CardTitle,
  Icon,
  Loader,
  Spinner,
  Toast,
  UiField,
  UiIconName,
  UiInput,
} from '#/ui';
import { HttpClient } from '@angular/common/http';
import { afterRenderEffect, Component, computed, inject, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { ImageCroppedEvent, ImageCropperComponent } from 'ngx-image-cropper';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import Auth from './auth/auth';
import { I18n, Language, TranslationKey } from './core/i18n/i18n';
import { LanguageService } from './core/language.service';
import { OwnStudent } from './core/own-student';
import { OwnTeacher } from './core/own-teacher';
import { ThemePreference, ThemeService } from './core/theme.service';

interface ProfileFormData {
  firstName: string;
  lastName: string;
  image: string;
  themePreference: ThemePreference;
}

@Component({
  selector: 'app-profile',
  imports: [
    Alert,
    Spinner,
    Breadcrumbs,
    Badge,
    Card,
    CardBody,
    CardTitle,
    UiField,
    UiInput,
    Button,
    FormField,
    RouterLink,
    Loader,
    ImageCropperComponent,
    Icon,
  ],
  template: `
    <div class="flex flex-col gap-6">
      <ui-breadcrumbs [items]="breadcrumbs()" />

      @if (auth.isUserLoading()) {
        <lib-loader />
      } @else if (!auth.user()) {
        <div uiAlert tone="warning">
          <ui-icon name="triangle-alert" />
          <span>{{ t('profile.loadFailed') }}</span>
        </div>
      } @else {
        <div class="sm:grid sm:grid-cols-3 sm:gap-6">
          <!-- Summary card -->
          <div class="sm:col-span-1">
            <div uiCard>
              <div uiCardBody class="items-center text-center gap-3">
                @if (avatarUrl()) {
                  <div class="avatar">
                    <div class="w-24 rounded-full ring ring-primary ring-offset-surface-1 ring-offset-2">
                      <img [src]="avatarUrl()" [alt]="auth.userInitials()" />
                    </div>
                  </div>
                } @else {
                  <div
                    class="flex h-24 w-24 items-center justify-center rounded-full text-3xl font-semibold text-white"
                    [style.background-color]="auth.user()?.color || 'var(--ui-ink-subtle)'"
                  >
                    {{ auth.userInitials() }}
                  </div>
                }
                <h2 uiCardTitle>{{ auth.userName() }}</h2>
                <p class="text-sm text-ink-muted">{{ auth.user()?.email }}</p>
                @if (roleLabel()) {
                  <span uiBadge tone="action">{{ roleLabel() }}</span>
                }
                @if (auth.user()?.organization?.name) {
                  <p class="text-xs text-ink-muted">{{ auth.user()?.organization?.name }}</p>
                }
                @if (ownTeacher.link(); as teacherLink) {
                  <a [routerLink]="teacherLink" class="link link-primary text-sm">{{ t('profile.teacherProfile') }}</a>
                }
                @if (ownStudent.link(); as studentLink) {
                  <a [routerLink]="studentLink" class="link link-primary inline-flex min-h-11 items-center text-sm" data-testid="own-student-link">{{ t('profile.studentProfile') }}</a>
                }
                @if (auth.user()?.emailVerified) {
                  <span uiBadge tone="success" size="sm" class="gap-1">
                    <ui-icon name="badge-check" class="text-sm" />
                    {{ t('profile.verified') }}
                  </span>
                } @else {
                  <span uiBadge tone="warning" size="sm">{{ t('profile.unverified') }}</span>
                }
              </div>
            </div>
          </div>

          <!-- Edit form -->
          <div class="sm:col-span-2">
            <div uiCard>
              <div uiCardBody class="gap-6">
                <div>
                  <h2 class="text-lg/7 font-semibold text-ink-strong">{{ t('profile.personalTitle') }}</h2>
                  <p class="mt-1 text-sm text-ink-muted">{{ t('profile.personalDescription') }}</p>
                </div>

                @if (saved()) {
                  <div uiAlert tone="success">
                    <ui-icon name="circle-check" />
                    <span>{{ t('profile.saved') }}</span>
                  </div>
                }

                @if (errorMessage()) {
                  <div uiAlert tone="danger">
                    <ui-icon name="circle-alert" />
                    <span>{{ errorMessage() }}</span>
                  </div>
                }

                <form (submit)="onSubmit($event)" novalidate="novalidate" class="space-y-4">
                  <div class="sm:grid sm:grid-cols-2 sm:gap-4">
                    <ui-field [label]="t('profile.firstName')" [field]="profileForm.firstName">
                      <input uiInput id="firstName" type="text" [formField]="profileForm.firstName" />
                    </ui-field>
                    <ui-field [label]="t('profile.lastName')" [field]="profileForm.lastName">
                      <input uiInput id="lastName" type="text" [formField]="profileForm.lastName" />
                    </ui-field>
                  </div>

                  <ui-field [label]="t('profile.email')" [hint]="t('profile.emailHint')">
                    <input uiInput id="email" type="email" [value]="auth.user()?.email" disabled />
                  </ui-field>

                  <ui-field [label]="t('profile.photo.label')">
                    <div class="flex flex-col sm:flex-row gap-4 items-start">
                      <div class="flex flex-col items-center gap-3">
                        <div
                          class="w-24 h-24 rounded-full border-2 border-dashed border-line flex items-center justify-center overflow-hidden bg-surface-0"
                        >
                          @if (isUploadingAvatar()) {
                            <span uiSpinner size="lg" class="text-primary"></span>
                          } @else if (avatarUrl()) {
                            <img [src]="avatarUrl()" [alt]="t('profile.photo.alt')" class="w-full h-full object-cover" />
                          } @else {
                            <ui-icon name="user" class="text-4xl text-ink-subtle" />
                          }
                        </div>
                        @if (avatarUrl() && !isUploadingAvatar()) {
                          <button
                            uiButton
                            variant="ghost"
                            size="sm"
                            type="button"
                            class="text-error"
                            (click)="removeAvatar()"
                          >
                            <ui-icon name="trash-2" class="text-sm" />
                            {{ t('profile.photo.remove') }}
                          </button>
                        }
                      </div>
                      <div class="flex-1">
                        <input
                          type="file"
                          id="avatarFileInput"
                          #avatarFileInput
                          class="hidden"
                          accept="image/png,image/jpeg,image/webp"
                          (change)="onAvatarFileSelected($event)"
                        />
                        <button
                          uiButton
                          type="button"
                          (click)="avatarFileInput.click()"
                          [disabled]="isUploadingAvatar()"
                        >
                          <ui-icon name="upload" />
                          {{ t(avatarUrl() ? 'profile.photo.change' : 'profile.photo.upload') }}
                        </button>
                        <p class="text-sm text-ink-subtle mt-2">{{ t('profile.photo.rules') }}</p>
                      </div>
                    </div>

                    @if (showAvatarCropper()) {
                      <div class="mt-4 p-4 bg-surface-0 rounded-lg">
                        <h3 class="font-medium mb-3">{{ t('profile.photo.cropTitle') }}</h3>
                        <p class="text-sm text-ink-muted mb-4">
                          {{ t('profile.photo.cropHelp') }}
                        </p>
                        <div class="flex flex-col lg:flex-row gap-6">
                          <div class="flex-1 min-w-0">
                            <image-cropper
                              [imageChangedEvent]="avatarChangedEvent()"
                              [aspectRatio]="1"
                              [resizeToWidth]="512"
                              [roundCropper]="false"
                              format="png"
                              (imageCropped)="onAvatarCropped($event)"
                              (loadImageFailed)="onAvatarLoadFailed()"
                            />
                          </div>
                          <div class="flex flex-col items-center gap-3 lg:w-48">
                            <span class="text-sm font-medium text-ink-muted">{{ t('profile.photo.preview') }}</span>
                            <div
                              class="w-32 h-32 rounded-full border-2 border-line flex items-center justify-center overflow-hidden bg-surface-1"
                            >
                              @if (avatarCropPreviewUrl()) {
                                <img [src]="avatarCropPreviewUrl()" [alt]="t('profile.photo.previewAlt')" class="w-full h-full object-cover" />
                              } @else {
                                <ui-icon name="crop" class="text-4xl text-ink-subtle" />
                              }
                            </div>
                          </div>
                        </div>
                        <div class="flex justify-end gap-2 mt-4">
                          <button uiButton variant="ghost" type="button" (click)="cancelAvatarCrop()">{{ t('profile.photo.cancel') }}</button>
                          <button
                            uiButton
                            variant="primary"
                            type="button"
                            (click)="applyAvatarCrop()"
                            [disabled]="!avatarCropPreviewUrl() || isUploadingAvatar()"
                          >
                            {{ t('profile.photo.apply') }}
                          </button>
                        </div>
                      </div>
                    }
                  </ui-field>

                  <ui-field [label]="t('profile.themeLabel')">
                    <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="t('profile.themeLabel')">
                      @for (option of themeOptions; track option.value) {
                        <button
                          uiButton
                          type="button"
                          [variant]="profileForm.themePreference().value() === option.value ? 'primary' : 'secondary'"
                          [attr.aria-pressed]="profileForm.themePreference().value() === option.value"
                          (click)="setTheme(option.value)"
                        >
                          <ui-icon [name]="option.icon" />
                          {{ t(option.label) }}
                        </button>
                      }
                    </div>
                  </ui-field>

                  <ui-field
                    [label]="t('language.label')"
                    [hint]="currentLanguage() === 'en' ? t('language.inProgress') : ''"
                  >
                    <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="t('language.label')">
                      @for (option of languageOptions(); track option.value) {
                        <button
                          uiButton
                          type="button"
                          class="h-auto min-h-10 max-w-full py-1.5 whitespace-normal"
                          [variant]="language.choice() === option.value ? 'primary' : 'secondary'"
                          [attr.aria-pressed]="language.choice() === option.value"
                          (click)="language.choose(option.value)"
                        >
                          {{ option.label }}
                        </button>
                      }
                    </div>
                  </ui-field>

                  <div class="flex justify-end gap-3 pt-2">
                    <a uiButton variant="ghost" routerLink="/home">{{ t('profile.cancel') }}</a>
                    <button
                      uiButton
                      [loading]="isSaving()"
                      variant="primary"
                      type="submit"
                      [disabled]="isSaving() || profileForm().invalid()"
                    >
                      {{ t('profile.save') }}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export default class Profile {
  public auth = inject(Auth);
  protected readonly ownTeacher = inject(OwnTeacher);
  protected readonly ownStudent = inject(OwnStudent);
  private http = inject(HttpClient);
  private toasts = inject(Toast);
  private themeService = inject(ThemeService);
  protected readonly language = inject(LanguageService);
  private i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly currentLanguage = this.i18n.language;

  public isSaving = signal(false);
  public saved = signal(false);
  /** A failed save: the server's own message, or ours, which follows the language. */
  private saveError = signal<{ message?: string } | null>(null);
  public errorMessage = computed(() => {
    const error = this.saveError();
    return error ? (error.message ?? this.t('profile.saveFailed')) : '';
  });

  // Avatar state
  public avatarUrl = signal<string | null>(null);
  public isUploadingAvatar = signal(false);
  public showAvatarCropper = signal(false);
  public avatarChangedEvent = signal<Event | null>(null);
  public avatarCropPreviewUrl = signal<string>('');
  private avatarCroppedBlob = signal<Blob | null>(null);
  private lastResolvedImage = signal<string | null>(null);

  public themeOptions: { value: ThemePreference; label: TranslationKey; icon: UiIconName }[] = [
    { value: 'light', label: 'theme.light', icon: 'sun' },
    { value: 'dark', label: 'theme.dark', icon: 'moon' },
    { value: 'system', label: 'theme.system', icon: 'sun-moon' },
  ];

  protected readonly languageOptions = computed((): { value: Language | null; label: string }[] => [
    { value: 'es', label: this.t('language.spanishOwnName') },
    { value: 'en', label: this.t('language.englishOwnName') },
    {
      value: null,
      label: this.t('language.organization', {
        language: this.t(this.language.organizationLanguage() === 'en' ? 'language.english' : 'language.spanish'),
      }),
    },
  ]);

  protected readonly breadcrumbs = computed(() => [
    { label: this.t('profile.breadcrumbHome'), link: '/' },
    { label: this.t('profile.breadcrumbProfile') },
  ]);

  public roleLabel = computed(() => {
    const role = this.auth.role();
    const labels: Record<string, TranslationKey> = {
      ADMIN: 'profile.role.admin',
      ORG_ADMIN: 'profile.role.orgAdmin',
      TEACHER: 'profile.role.teacher',
      STUDENT: 'profile.role.student',
      PARENT: 'profile.role.parent',
    };
    const key = role ? labels[role] : undefined;
    return key ? this.t(key) : (role ?? '');
  });

  #profileModel = signal<ProfileFormData>({
    firstName: '',
    lastName: '',
    image: '',
    themePreference: 'system',
  });

  public profileForm = form(this.#profileModel, (schemaPath) => {
    required(schemaPath.firstName, { message: () => this.t('profile.firstNameRequired') });
    required(schemaPath.lastName, { message: () => this.t('profile.lastNameRequired') });
  });

  constructor() {
    afterRenderEffect(() => {
      const user = this.auth.user();
      if (user) {
        this.seedForm(user.id, {
          firstName: user.firstName ?? '',
          lastName: user.lastName ?? '',
          image: user.image ?? '',
          themePreference: (user.themePreference as ThemePreference) || 'system',
        });
      }
      this.resolveAvatar();
    });
  }

  /** What the form was last filled with, to tell a change on the account from one typed here. */
  #seeded: (ProfileFormData & { userId: string }) | null = null;

  /**
   * The user is updated while the page is open (language, theme, photo). Only the fields that changed on the
   * account are copied over, so text typed and not yet saved stays.
   */
  private seedForm(userId: string, saved: ProfileFormData) {
    const previous = this.#seeded?.userId === userId ? this.#seeded : null;
    this.#seeded = { ...saved, userId };
    this.#profileModel.update((model) => {
      if (!previous) return saved;
      const changed = (Object.keys(saved) as (keyof ProfileFormData)[]).filter((key) => saved[key] !== previous[key]);
      return changed.length ? { ...model, ...Object.fromEntries(changed.map((key) => [key, saved[key]])) } : model;
    });
  }

  private resolveAvatar() {
    const user = this.auth.user();
    const image = user?.image ?? '';

    if (this.lastResolvedImage() === image) {
      return;
    }
    this.lastResolvedImage.set(image);

    if (!image) {
      this.avatarUrl.set(null);
      return;
    }
    if (image.startsWith('http')) {
      this.avatarUrl.set(image);
      return;
    }

    const userId = user?.id;
    if (!userId) {
      this.avatarUrl.set(null);
      return;
    }

    firstValueFrom(this.http.get<{ url: string | null }>(`/api/v1/users/${userId}/presigned-avatar-url`))
      .then((r) => this.avatarUrl.set(r.url))
      .catch(() => this.avatarUrl.set(null));
  }

  onAvatarFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      if (file.size > 5 * 1024 * 1024) {
        this.toasts.showError(this.t('profile.photo.tooLarge'));
        return;
      }
      this.avatarChangedEvent.set(event);
      this.showAvatarCropper.set(true);
    }
  }

  onAvatarCropped(event: ImageCroppedEvent): void {
    if (event.blob) {
      this.avatarCroppedBlob.set(event.blob);
      const previousUrl = this.avatarCropPreviewUrl();
      if (previousUrl) {
        URL.revokeObjectURL(previousUrl);
      }
      this.avatarCropPreviewUrl.set(URL.createObjectURL(event.blob));
    }
  }

  onAvatarLoadFailed(): void {
    this.toasts.showError(this.t('profile.photo.loadFailed'));
    this.cancelAvatarCrop();
  }

  cancelAvatarCrop(): void {
    this.showAvatarCropper.set(false);
    this.avatarChangedEvent.set(null);
    this.avatarCroppedBlob.set(null);
    const previewUrl = this.avatarCropPreviewUrl();
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    this.avatarCropPreviewUrl.set('');
  }

  async applyAvatarCrop(): Promise<void> {
    const blob = this.avatarCroppedBlob();
    if (!blob) {
      this.toasts.showError(this.t('profile.photo.processFailed'));
      return;
    }

    this.showAvatarCropper.set(false);
    this.avatarChangedEvent.set(null);
    const cropPreview = this.avatarCropPreviewUrl();
    if (cropPreview) {
      URL.revokeObjectURL(cropPreview);
    }
    this.avatarCropPreviewUrl.set('');

    await this.uploadAvatar(blob);
  }

  private async uploadAvatar(blob: Blob): Promise<void> {
    const user = this.auth.user();
    if (!user?.id) {
      return;
    }

    this.isUploadingAvatar.set(true);

    try {
      const { uploadUrl, storageKey } = await firstValueFrom(
        this.http.post<{ uploadUrl: string; storageKey: string }>('/api/v1/users/avatar-upload-url', {
          userId: user.id,
          mimeType: 'image/png',
        }),
      );

      const response = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        body: blob,
      });

      if (!response.ok) {
        throw new Error('Error al subir la imagen');
      }

      await firstValueFrom(this.http.patch(`/api/v1/users/${user.id}/avatar`, { image: storageKey }));

      this.#profileModel.update((m) => ({ ...m, image: storageKey }));
      await this.auth.reloadUser();
      this.toasts.showSuccess(this.t('profile.photo.updated'));
    } catch (error) {
      console.error('Error uploading avatar:', error);
      this.toasts.showError(this.t('profile.photo.uploadFailed'));
    } finally {
      this.isUploadingAvatar.set(false);
      this.avatarCroppedBlob.set(null);
    }
  }

  async removeAvatar(): Promise<void> {
    const user = this.auth.user();
    if (!user?.id) {
      return;
    }

    this.isUploadingAvatar.set(true);
    try {
      await firstValueFrom(this.http.patch(`/api/v1/users/${user.id}/avatar`, { image: '' }));
      this.#profileModel.update((m) => ({ ...m, image: '' }));
      await this.auth.reloadUser();
      this.toasts.showSuccess(this.t('profile.photo.removed'));
    } catch (error) {
      console.error('Error removing avatar:', error);
      this.toasts.showError(this.t('profile.photo.removeFailed'));
    } finally {
      this.isUploadingAvatar.set(false);
    }
  }

  setTheme(value: ThemePreference) {
    this.#profileModel.update((m) => ({ ...m, themePreference: value }));
    void this.themeService.setTheme(value);
  }

  onSubmit(event: Event) {
    event.preventDefault();

    this.profileForm.firstName().markAsTouched();
    this.profileForm.lastName().markAsTouched();

    submit(this.profileForm, async () => {
      const user = this.auth.user();
      if (!user?.id) return;

      this.isSaving.set(true);
      this.saved.set(false);
      this.saveError.set(null);

      const formValue = this.profileForm().value();

      try {
        await firstValueFrom(
          this.http.patch('/api/v1/users', {
            id: user.id,
            firstName: formValue.firstName,
            lastName: formValue.lastName,
            image: formValue.image || null,
            themePreference: formValue.themePreference,
          }),
        );
        await this.auth.reloadUser();
        this.saved.set(true);
        this.toasts.showSuccess(this.t('profile.savedToast'));
      } catch (err: unknown) {
        const httpErr = err as { error?: { message?: string }; message?: string };
        this.saveError.set({ message: httpErr?.error?.message ?? httpErr?.message });
        this.toasts.showError(this.errorMessage());
      } finally {
        this.isSaving.set(false);
      }
    });
  }
}
