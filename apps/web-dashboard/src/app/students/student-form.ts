import {
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  Confirmation,
  Icon,
  Loader,
  Toast,
  UiCheckbox,
  UiChoice,
  UiField,
  UiInput,
  UiSelect,
  Formats,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, effect, ElementRef, HostListener, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { disabled, email, form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import Auth from '../auth/auth';
import { ProfilePhotoEditor } from '../core/profile-photo-editor';
import Store from '../core/store';
import { isValidId } from '../core/validators';
import { PhotoConsent, PhotoConsentEditor } from './photo-consent';
import {
  blockingRequired,
  changedFields,
  EMPTY_STUDENT_FORM,
  FIELD_SECTIONS,
  firstInvalidField,
  FORM_SECTIONS,
  FormField as StudentField,
  FormSectionId,
  isPkPlan,
  mapSaveError,
  missingRequired,
  REQUIRED_MESSAGES,
  PK_NO_ACCESS,
  PlanNames,
  PROFILE_SECTION_FIELDS,
  SECTION_STATE_LABELS,
  SectionState,
  sectionStates,
  STUDENT_CODE_HINT,
  STUDENT_CODE_PENDING,
  StudentFormModel,
  studentArticle,
  studentRequest,
  unsavedLabel,
} from './student-form-state';
import {
  addContact,
  canAddContact,
  canRemoveContact,
  ContactDraft,
  contactChanges,
  contactsBlockSubmit,
  contactDrafts,
  contactIssues,
  contactsFailedMessage,
  contactsMissing,
  contactsRequest,
  copyGuardian,
  GuardianOption,
  MAX_CONTACTS,
  moveContact,
  removeContact,
  CONTACTS_REQUIRED_MESSAGE,
} from './student-emergency-contacts';
import {
  addHealthItem,
  BLOOD_TYPES,
  canAddHealthItem,
  fileSizeLabel,
  HEALTH_KINDS,
  HEALTH_SEVERITIES,
  healthBlocksSubmit,
  healthChanges,
  healthDraft,
  HealthDraft,
  healthFailedMessage,
  healthItemIssues,
  healthRequest,
  KEEP_PLAN,
  KIND_LABELS,
  MAX_HEALTH_ITEMS,
  PLAN_ACCEPT,
  PlanChange,
  planFileProblem,
  removeHealthItem,
  SavedHealth,
  SEVERITY_LABELS,
} from './student-health-editor';
import { LeaveGuarded } from './student-form-leave';
import { StudentFamilyEditor } from './student-family-editor';
import {
  choiceChanges,
  choiceIsComplete,
  createHouseholdRequest,
  HOUSEHOLD_MISSING_MESSAGE,
  HouseholdChoice,
  HouseholdDraft,
  householdChanges,
  householdDraft,
  householdRequest,
  LinkedGuardian,
} from './student-household';
import { StudentProfile, StudentViewer } from './student-layout';

/** A group as `GET /class-groups/by-school/:id` returns it. */
interface GroupOption {
  id: string;
  name: string;
  studyPlanId: string;
  studyPlan?: (PlanNames & { id: string; level?: number }) | null;
  teacher?: { firstName?: string; fatherName?: string } | null;
}

type SavedContactList = { id?: string; name: string; relationship: string; phone: string; priority: number }[];

type RefusedFields = Partial<Record<StudentField, { message: string; value: string | boolean }>>;

/** "Editando como": the caller's row of the matrix, as the server resolved it (the page derives no role). */
const VIEWER_LABELS: Record<StudentViewer, string> = {
  admin: 'Administración',
  staff: 'Secretaría',
  teacher: 'Docente',
  guardian: 'Acudiente',
  self: 'Estudiante',
};

const STATE_TONES: Record<SectionState, string> = {
  complete: 'text-success',
  missing: 'text-warning',
  restricted: 'text-ink-muted',
  optional: 'text-ink-muted',
};

/**
 * The student form (PPL-002 FR .6 to .8): numbered sections with a side menu that shows each section's
 * state, a sticky bar with the unsaved-change count, and a confirmation when leaving with changes. The
 * photo and the image consent save on their own; the rest saves with "Guardar cambios".
 */
@Component({
  selector: 'app-student-form',
  imports: [
    Breadcrumbs,
    Button,
    Card,
    CardBody,
    FormField,
    Icon,
    Loader,
    PhotoConsentEditor,
    ProfilePhotoEditor,
    RouterLink,
    StudentFamilyEditor,
    UiCheckbox,
    UiChoice,
    UiField,
    UiInput,
    UiSelect,
  ],
  template: `
    <ui-breadcrumbs
      [items]="
        isEditMode()
          ? [
              { label: 'Inicio', link: '/' },
              { label: 'Alumnos', link: '/students' },
              { label: displayName() || 'Estudiante', link: '/students/' + id() },
              { label: 'Editar' },
            ]
          : [{ label: 'Inicio', link: '/' }, { label: 'Alumnos', link: '/students' }, { label: 'Nuevo' }]
      "
    />

    <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">{{ isEditMode() ? 'Editar estudiante' : 'Nuevo estudiante' }}</h1>
      @if (editingAs(); as label) {
        <p class="rounded-full border border-line bg-surface-1 px-3 py-1 text-sm text-ink-muted" data-testid="editing-as">{{ label }}</p>
      }
    </div>

    @if (isEditMode() && studentResource.isLoading()) {
      <lib-loader />
    } @else {
      <form (submit)="onSubmit($event)" novalidate>
        <div class="flex flex-wrap items-start gap-6">
          <nav
            aria-label="Secciones del formulario"
            class="w-full rounded-box border border-line bg-surface-1 p-2 lg:sticky lg:top-4 lg:w-64 lg:shrink-0"
          >
            <ul class="flex flex-col">
              @for (section of sections; track section.id) {
                @let state = states()[section.id];
                <li>
                  <a
                    [href]="'#section-' + section.id"
                    class="flex min-h-11 items-center gap-3 rounded-field px-2 text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary"
                    [attr.aria-current]="current() === section.id ? 'location' : null"
                    [attr.data-testid]="'menu-' + section.id"
                    (click)="goTo(section.id, $event)"
                  >
                    <span
                      class="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                      [class]="current() === section.id ? 'bg-primary text-primary-content' : 'bg-surface-3 text-ink-strong'"
                      aria-hidden="true"
                    >
                      {{ section.number }}
                    </span>
                    <span class="min-w-0 flex-1 truncate font-medium text-ink-strong">{{ section.label }}</span>
                    <span class="text-xs font-medium" [class]="stateTone(state)" [attr.data-testid]="'state-' + section.id">
                      {{ stateLabel(state) }}
                    </span>
                  </a>
                </li>
              }
            </ul>
          </nav>

          <div class="flex min-w-0 flex-[1_1_28rem] flex-col gap-6 pb-4">
            <!-- 1 · Foto y consentimiento (PPL-001) -->
            <section uiCard id="section-photo" aria-labelledby="section-photo-title" (focusin)="current.set('photo')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-photo-title" class="text-lg/7 font-semibold text-ink-strong">1 · Foto oficial y consentimiento</h2>
                  <p class="text-sm text-ink-muted">{{ sections[0].description }}</p>
                </header>
                @if (!isEditMode()) {
                  <p class="text-sm text-ink-muted">Podrás subir la foto y registrar el consentimiento cuando el registro esté creado.</p>
                } @else if (!canEditPhoto() && !canEditConsent()) {
                  <p class="text-sm text-ink-muted" data-testid="photo-restricted">No tienes permiso para cambiar la foto ni el consentimiento.</p>
                }
                @if (canEditPhoto()) {
                  <app-profile-photo-editor
                    kind="students"
                    [personId]="id()!"
                    [name]="photoName()"
                    [initials]="photoInitials()"
                    [color]="studentResource.value()?.color"
                  />
                }
                @if (canEditConsent()) {
                  <div class="flex flex-col gap-2">
                    <h3 class="text-sm font-semibold text-ink-strong">Consentimiento de imagen</h3>
                    <p class="text-sm text-ink-muted">
                      Sin autorización, la foto solo la ven la administración y los acudientes del estudiante. Se guarda aparte del resto
                      del formulario.
                    </p>
                    <app-photo-consent [studentId]="id()!" [consent]="consent()" [guardians]="guardians()" (saved)="consent.set($event)" />
                  </div>
                }
              </div>
            </section>

            <!-- 2 · Identidad -->
            <section uiCard id="section-identity" aria-labelledby="section-identity-title" (focusin)="current.set('identity')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-identity-title" class="text-lg/7 font-semibold text-ink-strong">2 · Identidad</h2>
                  <p class="text-sm text-ink-muted">{{ sections[1].description }}</p>
                </header>
                <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                  <ui-field label="Primer nombre" [field]="studentForm.firstName" [error]="fieldError('firstName')">
                    <input uiInput id="firstName" type="text" autocomplete="off" class="min-h-11" [formField]="studentForm.firstName" />
                  </ui-field>
                  <ui-field label="Segundo nombre" [field]="studentForm.middleName" optional>
                    <input uiInput id="middleName" type="text" autocomplete="off" class="min-h-11" [formField]="studentForm.middleName" />
                  </ui-field>
                  <ui-field label="Apellido paterno" [field]="studentForm.fatherName" [error]="fieldError('fatherName')">
                    <input uiInput id="fatherName" type="text" autocomplete="off" class="min-h-11" [formField]="studentForm.fatherName" />
                  </ui-field>
                  <ui-field label="Apellido materno" [field]="studentForm.motherName" optional>
                    <input uiInput id="motherName" type="text" autocomplete="off" class="min-h-11" [formField]="studentForm.motherName" />
                  </ui-field>
                  <ui-field label="Nombre preferido" [field]="studentForm.preferredName" optional hint="Así la llaman en clase y en la app.">
                    <input uiInput id="preferredName" type="text" autocomplete="off" class="min-h-11" [formField]="studentForm.preferredName" />
                  </ui-field>
                  @if (canEdit('documentId')) {
                    <ui-field
                      label="Cédula"
                      [field]="studentForm.documentId"
                      [error]="fieldError('documentId')"
                      hint="Formato 8-000-0000. Solo administración la ve completa."
                    >
                      <input uiInput id="documentId" type="text" autocomplete="off" class="min-h-11 font-mono" [formField]="studentForm.documentId" />
                    </ui-field>
                  }
                  @if (canEdit('birthDate')) {
                    <ui-field label="Fecha de nacimiento" [field]="studentForm.birthDate" [error]="fieldError('birthDate')">
                      <input uiInput id="birthDate" type="date" class="min-h-11" [formField]="studentForm.birthDate" />
                    </ui-field>
                  }
                  <ui-field label="Género" [field]="studentForm.gender" [error]="fieldError('gender')">
                    <select uiSelect id="gender" class="min-h-11" [formField]="studentForm.gender">
                      <option value="" disabled>---Seleccionar---</option>
                      <option value="MALE">Masculino</option>
                      <option value="FEMALE">Femenino</option>
                    </select>
                  </ui-field>
                </div>
              </div>
            </section>

            <!-- 3 · Matrícula -->
            <section uiCard id="section-enrollment" aria-labelledby="section-enrollment-title" (focusin)="current.set('enrollment')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-enrollment-title" class="text-lg/7 font-semibold text-ink-strong">3 · Matrícula</h2>
                  <p class="text-sm text-ink-muted">{{ sections[2].description }}</p>
                </header>
                <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                  <ui-field label="Código de estudiante" [hint]="codeHint">
                    <input
                      uiInput
                      id="studentCode"
                      type="text"
                      readonly
                      aria-readonly="true"
                      class="min-h-11 bg-surface-2 font-mono"
                      [value]="studentCode()"
                      data-testid="student-code"
                    />
                  </ui-field>
                  <ui-field label="Fecha de ingreso" [field]="studentForm.enrolledAt" optional>
                    <input uiInput id="enrolledAt" type="date" class="min-h-11" [formField]="studentForm.enrolledAt" />
                  </ui-field>
                  <ui-field label="Plan de estudios" [field]="studentForm.studyPlanId" [error]="fieldError('studyPlanId')">
                    <select uiSelect id="studyPlanId" class="min-h-11" [formField]="studentForm.studyPlanId" (change)="onPlanChange()">
                      <option value="">---Seleccionar---</option>
                      @for (plan of planOptions(); track plan.id) {
                        <option [value]="plan.id">{{ plan.name }}</option>
                      }
                    </select>
                  </ui-field>
                  <ui-field label="Grupo" [field]="studentForm.classGroupId" [error]="fieldError('classGroupId')">
                    <select uiSelect id="classGroupId" class="min-h-11" [formField]="studentForm.classGroupId">
                      <option value="">---Sin grupo---</option>
                      @for (group of groupOptions(); track group.id) {
                        <option [value]="group.id">{{ groupLabel(group) }}</option>
                      }
                    </select>
                  </ui-field>
                  @if (canEdit('phone')) {
                    <ui-field label="Teléfono del estudiante" [field]="studentForm.phone" optional hint="Déjalo vacío en PK y primaria.">
                      <input uiInput id="phone" type="tel" placeholder="6000-0000" class="min-h-11" [formField]="studentForm.phone" />
                    </ui-field>
                  }
                </div>

                <div class="flex flex-col gap-4 border-t border-line pt-4">
                  <fieldset class="flex flex-col gap-2">
                    <legend class="text-sm font-semibold text-ink-strong">Estado</legend>
                    <div class="flex flex-wrap gap-1" role="radiogroup" aria-label="Estado de matrícula">
                      @for (status of statuses; track status.value) {
                        <button
                          type="button"
                          role="radio"
                          uiButton
                          class="min-h-11"
                          [variant]="model().enrollmentStatus === status.value ? 'primary' : 'ghost'"
                          [attr.aria-checked]="model().enrollmentStatus === status.value"
                          (click)="studentForm.enrollmentStatus().value.set(status.value)"
                        >
                          {{ status.label }}
                        </button>
                      }
                    </div>
                  </fieldset>

                  <div class="rounded-box bg-surface-2 p-3" data-testid="access-panel">
                    @if (hasAccess()) {
                      <p class="text-sm text-ink-strong">
                        <ui-icon name="circle-check" class="mr-1 text-success" />
                        Tiene acceso a Skooltrak{{ accountEmail() ? ' con ' + accountEmail() : '' }}.
                      </p>
                    } @else {
                      <ui-choice
                        [label]="'Crear acceso a Skooltrak para ' + article() + ' estudiante'"
                        [field]="studentForm.createAccess"
                        [error]="fieldError('createAccess')"
                        [hint]="accessHint()"
                      >
                        <input type="checkbox" uiCheckbox id="createAccess" class="mt-1" [formField]="studentForm.createAccess" />
                      </ui-choice>
                      @if (model().createAccess && !isPk()) {
                        <ui-field class="mt-3" label="Correo del estudiante" [field]="studentForm.accessEmail" [error]="fieldError('accessEmail')">
                          <input uiInput id="accessEmail" type="email" autocomplete="off" class="min-h-11" [formField]="studentForm.accessEmail" />
                        </ui-field>
                      }
                    }
                  </div>
                </div>
              </div>
            </section>

            <!-- 4 · Familia -->
            <section uiCard id="section-family" aria-labelledby="section-family-title" (focusin)="current.set('family')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-family-title" class="text-lg/7 font-semibold text-ink-strong">4 · Familia</h2>
                  <p class="text-sm text-ink-muted">{{ sections[3].description }}</p>
                </header>
                <app-student-family-editor
                  [studentId]="id()"
                  [household]="studentResource.value()?.household"
                  [canEditHousehold]="canEditHousehold()"
                  [canManageGuardians]="canManageGuardians()"
                  [fatherName]="model().fatherName"
                  [motherName]="model().motherName"
                  [error]="householdError()"
                  [showIssues]="householdAttempted()"
                  [(draft)]="householdEdit"
                  [(choice)]="householdChoice"
                  [(guardians)]="linkedGuardians"
                />
                @if (householdSaveError(); as message) {
                  <p class="text-sm text-error" role="alert" data-testid="household-error">{{ message }}</p>
                }
              </div>
            </section>

            <!-- 5 · Contactos de emergencia -->
            <section uiCard id="section-emergency" aria-labelledby="section-emergency-title" (focusin)="current.set('emergency')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-emergency-title" class="text-lg/7 font-semibold text-ink-strong">5 · Contactos de emergencia</h2>
                  <p class="text-sm text-ink-muted">{{ sections[4].description }}</p>
                </header>
                @if (canEditContacts()) {
                  <ol class="flex flex-col gap-3" data-testid="contacts">
                    @for (contact of contacts(); track contact.key; let i = $index) {
                      @let issues = contactErrors()[i];
                      <li class="flex flex-wrap items-start gap-2 rounded-box bg-surface-2 p-3" [attr.data-testid]="'contact-' + (i + 1)">
                        <span class="mt-2 grid size-7 shrink-0 place-items-center rounded-full bg-surface-3 text-xs font-semibold text-ink-strong" aria-hidden="true">{{ i + 1 }}</span>
                        <div class="flex min-w-0 flex-[1_1_10rem] flex-col gap-1">
                          <input
                            uiInput
                            type="text"
                            autocomplete="off"
                            class="min-h-11"
                            placeholder="Nombre"
                            [attr.id]="'contact-name-' + i"
                            [attr.aria-label]="'Nombre del contacto ' + (i + 1)"
                            [attr.aria-invalid]="issues?.name ? 'true' : null"
                            [value]="contact.name"
                            (input)="editContact(i, 'name', $event)"
                          />
                          @if (issues?.name) {
                            <p class="text-xs text-error" role="alert">{{ issues?.name }}</p>
                          }
                        </div>
                        <div class="flex min-w-0 flex-[1_1_8rem] flex-col gap-1">
                          <input
                            uiInput
                            type="text"
                            autocomplete="off"
                            class="min-h-11"
                            placeholder="Parentesco"
                            [attr.aria-label]="'Parentesco del contacto ' + (i + 1)"
                            [value]="contact.relationship"
                            (input)="editContact(i, 'relationship', $event)"
                          />
                        </div>
                        <div class="flex min-w-0 flex-[1_1_8rem] flex-col gap-1">
                          <input
                            uiInput
                            type="tel"
                            autocomplete="off"
                            class="min-h-11"
                            placeholder="Teléfono"
                            [attr.id]="'contact-phone-' + i"
                            [attr.aria-label]="'Teléfono del contacto ' + (i + 1)"
                            [attr.aria-invalid]="issues?.phone ? 'true' : null"
                            [value]="contact.phone"
                            (input)="editContact(i, 'phone', $event)"
                          />
                          @if (issues?.phone) {
                            <p class="text-xs text-error" role="alert">{{ issues?.phone }}</p>
                          }
                        </div>
                        <div class="flex shrink-0 items-center">
                          <button
                            type="button"
                            uiButton
                            variant="ghost"
                            class="min-h-11 min-w-11"
                            [attr.aria-label]="'Subir contacto ' + (i + 1)"
                            [disabled]="i === 0"
                            (click)="moveContact(i, -1)"
                          >
                            <ui-icon name="arrow-up" />
                          </button>
                          <button
                            type="button"
                            uiButton
                            variant="ghost"
                            class="min-h-11 min-w-11"
                            [attr.aria-label]="'Bajar contacto ' + (i + 1)"
                            [disabled]="i === contacts().length - 1"
                            (click)="moveContact(i, 1)"
                          >
                            <ui-icon name="arrow-down" />
                          </button>
                          <button
                            type="button"
                            uiButton
                            variant="ghost"
                            class="min-h-11 min-w-11"
                            [attr.aria-label]="'Quitar contacto ' + (i + 1)"
                            [disabled]="!canRemove()"
                            (click)="removeContact(i)"
                          >
                            <ui-icon name="trash-2" />
                          </button>
                        </div>
                      </li>
                    }
                  </ol>
                  @if (contactsError(); as message) {
                    <p class="text-sm text-error" role="alert" data-testid="contacts-error">{{ message }}</p>
                  }
                  <div class="flex flex-wrap items-start gap-2">
                    <button type="button" uiButton variant="secondary" class="min-h-11" [disabled]="!canAdd()" (click)="addContactRow()">
                      Agregar contacto
                    </button>
                    <div class="relative">
                      <button
                        type="button"
                        uiButton
                        variant="secondary"
                        class="min-h-11"
                        aria-controls="copy-guardian-list"
                        [attr.aria-expanded]="copyOpen()"
                        [disabled]="!canAdd() || !guardians().length"
                        (click)="copyOpen.set(!copyOpen())"
                      >
                        Copiar de un acudiente
                      </button>
                      @if (copyOpen()) {
                        <ul id="copy-guardian-list" class="mt-1 flex min-w-64 flex-col rounded-box border border-line bg-surface-1 p-1" data-testid="copy-guardian-list">
                          @for (guardian of guardians(); track guardian.id) {
                            <li>
                              <button
                                type="button"
                                class="flex min-h-11 w-full flex-col items-start justify-center rounded-field px-3 text-left text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary"
                                (click)="copyFromGuardian(guardian)"
                              >
                                <span class="font-medium text-ink-strong">{{ guardian.name }}</span>
                                <span class="text-xs text-ink-muted">{{ guardian.relationship }}{{ guardian.phone ? ' · ' + guardian.phone : '' }}</span>
                              </button>
                            </li>
                          }
                        </ul>
                      }
                    </div>
                  </div>
                  @if (!canAdd()) {
                    <p class="text-xs text-ink-muted">Máximo {{ maxContacts }} contactos.</p>
                  } @else if (!guardians().length) {
                    <p class="text-xs text-ink-muted">Copiar de un acudiente está disponible cuando el estudiante tiene acudientes vinculados.</p>
                  }
                } @else {
                  <p class="text-sm text-ink-muted">No tienes permiso para ver ni editar los contactos de emergencia.</p>
                }
              </div>
            </section>

            <!-- 6 · Salud -->
            <section uiCard id="section-health" aria-labelledby="section-health-title" (focusin)="current.set('health')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-health-title" class="text-lg/7 font-semibold text-ink-strong">6 · Salud</h2>
                  <p class="text-sm text-ink-muted">{{ sections[5].description }}</p>
                </header>
                @if (canEditHealth()) {
                  <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                    <div class="flex flex-col gap-1">
                      <label for="bloodType" class="text-sm font-medium text-ink-strong">
                        Tipo de sangre <span class="font-normal text-ink-muted">(opcional)</span>
                      </label>
                      <select uiSelect id="bloodType" class="min-h-11" [value]="health().bloodType" (change)="editBloodType($event)">
                        <option value="">---Seleccionar---</option>
                        @for (type of bloodTypeOptions(); track type) {
                          <option [value]="type" [selected]="type === health().bloodType">{{ type }}</option>
                        }
                      </select>
                    </div>
                  </div>

                  <fieldset class="flex flex-col gap-3">
                    <legend class="text-sm font-semibold text-ink-strong">Alergias y condiciones</legend>
                    <p class="text-xs text-ink-muted">
                      Marca «Mostrar en el aula» en lo que los docentes del estudiante deben saber: verán solo el nombre y la severidad.
                    </p>
                    @if (health().items.length) {
                      <ul class="flex flex-col gap-3" data-testid="health-items">
                        @for (item of health().items; track item.key; let i = $index) {
                          @let issues = healthIssues()[i];
                          <li class="flex flex-wrap items-start gap-3 rounded-box bg-surface-2 p-3" [attr.data-testid]="'health-item-' + (i + 1)">
                            <div class="flex min-w-0 flex-[0_1_9rem] flex-col gap-1">
                              <label [attr.for]="'health-kind-' + i" class="text-xs font-medium text-ink-strong">Tipo</label>
                              <select uiSelect class="min-h-11" [attr.id]="'health-kind-' + i" [value]="item.kind" (change)="editItem(i, 'kind', $event)">
                                @for (kind of kinds; track kind) {
                                  <option [value]="kind" [selected]="kind === item.kind">{{ kindLabels[kind] }}</option>
                                }
                              </select>
                            </div>
                            <div class="flex min-w-0 flex-[1_1_12rem] flex-col gap-1">
                              <label [attr.for]="'health-name-' + i" class="text-xs font-medium text-ink-strong">Nombre</label>
                              <input
                                uiInput
                                type="text"
                                autocomplete="off"
                                class="min-h-11"
                                placeholder="Ej: Maní, asma"
                                [attr.id]="'health-name-' + i"
                                [attr.aria-invalid]="issues?.name ? 'true' : null"
                                [value]="item.name"
                                (input)="editItem(i, 'name', $event)"
                              />
                              @if (issues?.name) {
                                <p class="text-xs text-error" role="alert">{{ issues?.name }}</p>
                              }
                            </div>
                            <div class="flex min-w-0 flex-[0_1_9rem] flex-col gap-1">
                              <label [attr.for]="'health-severity-' + i" class="text-xs font-medium text-ink-strong">Severidad</label>
                              <select uiSelect class="min-h-11" [attr.id]="'health-severity-' + i" [value]="item.severity" (change)="editItem(i, 'severity', $event)">
                                @for (severity of severities; track severity) {
                                  <option [value]="severity" [selected]="severity === item.severity">{{ severityLabels[severity] }}</option>
                                }
                              </select>
                            </div>
                            <div class="flex min-h-11 shrink-0 items-center gap-2 self-end">
                              <input
                                type="checkbox"
                                uiCheckbox
                                [attr.id]="'health-show-' + i"
                                [checked]="item.showInClassroom"
                                (change)="editItem(i, 'showInClassroom', $event)"
                              />
                              <label [attr.for]="'health-show-' + i" class="text-sm text-ink-strong">Mostrar en el aula</label>
                            </div>
                            <button
                              type="button"
                              uiButton
                              variant="ghost"
                              class="min-h-11 min-w-11 shrink-0 self-end"
                              [attr.aria-label]="'Quitar ' + (item.name.trim() || 'elemento ' + (i + 1))"
                              (click)="removeItem(i)"
                            >
                              <ui-icon name="trash-2" />
                            </button>
                          </li>
                        }
                      </ul>
                    } @else {
                      <p class="text-sm text-ink-subtle" data-testid="health-empty">Sin alergias ni condiciones registradas.</p>
                    }
                    <div>
                      <button type="button" uiButton variant="secondary" class="min-h-11" [disabled]="!canAddItem()" (click)="addItem()">
                        Agregar alergia o condición
                      </button>
                    </div>
                    @if (!canAddItem()) {
                      <p class="text-xs text-ink-muted">Máximo {{ maxItems }} elementos.</p>
                    }
                  </fieldset>

                  <div class="flex flex-col gap-1">
                    <label for="medications" class="text-sm font-medium text-ink-strong">
                      Medicamentos <span class="font-normal text-ink-muted">(opcional)</span>
                    </label>
                    <textarea
                      uiInput
                      id="medications"
                      rows="3"
                      placeholder="Medicamentos que toma o que puede necesitar, con la dosis."
                      [value]="health().medications"
                      (input)="editMedications($event)"
                    ></textarea>
                  </div>

                  <div class="flex flex-col gap-2" data-testid="health-plan">
                    <label for="emergencyPlan" class="text-sm font-medium text-ink-strong">
                      Plan de emergencia <span class="font-normal text-ink-muted">(PDF, JPG o PNG, hasta 10 MB; opcional)</span>
                    </label>
                    @if (planStatus(); as status) {
                      <p class="flex flex-wrap items-center gap-2 text-sm text-ink-strong" data-testid="plan-status">
                        <ui-icon name="file-text" class="text-ink-muted" />
                        <span>{{ status.text }}</span>
                        @if (status.undo) {
                          <button type="button" uiButton variant="ghost" class="min-h-11" (click)="undoPlan()">{{ status.undo }}</button>
                        }
                        @if (status.remove) {
                          <button type="button" uiButton variant="ghost" class="min-h-11" (click)="removePlan()">Quitar plan</button>
                        }
                      </p>
                    }
                    <input
                      id="emergencyPlan"
                      type="file"
                      class="file-input min-h-11 w-full max-w-md"
                      [attr.accept]="planAccept"
                      [attr.aria-invalid]="planError() ? 'true' : null"
                      (change)="pickPlan($event)"
                    />
                    @if (planError(); as message) {
                      <p class="text-sm text-error" role="alert" data-testid="plan-file-error">{{ message }}</p>
                    }
                  </div>

                  @if (healthError(); as message) {
                    <p class="text-sm text-error" role="alert" data-testid="health-error">{{ message }}</p>
                  }
                } @else {
                  <div class="flex items-start gap-3 rounded-box bg-surface-2 p-4" data-testid="health-locked">
                    <ui-icon name="lock" class="mt-0.5 text-lg text-ink-muted" />
                    <div class="flex flex-col gap-1">
                      <p class="text-sm font-semibold text-ink-strong">No tienes permiso para ver ni editar la salud del estudiante.</p>
                      <p class="text-sm text-ink-muted">
                        Enfermería completa esta sección. Las alertas para el aula se ven en el perfil.
                      </p>
                    </div>
                  </div>
                }
              </div>
            </section>

            <!-- 7 · Apoyos de aprendizaje -->
            <section uiCard id="section-supports" aria-labelledby="section-supports-title" (focusin)="current.set('supports')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-supports-title" class="text-lg/7 font-semibold text-ink-strong">7 · Apoyos de aprendizaje</h2>
                </header>
                @if (canEditSupports()) {
                  <ui-field label="Apoyos de aprendizaje" [field]="studentForm.accommodations" [hint]="sections[6].description" optional>
                    <textarea uiInput id="accommodations" rows="4" class="min-h-11" [formField]="studentForm.accommodations"></textarea>
                  </ui-field>
                } @else {
                  <p class="text-sm text-ink-muted" data-testid="supports-locked">No tienes permiso para editar los apoyos de aprendizaje.</p>
                }
              </div>
            </section>
          </div>
        </div>

        <!-- Bottom bar -->
        <div
          class="sticky bottom-0 z-10 -mx-4 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-1 px-4 py-3"
          data-testid="form-bar"
        >
          <p class="flex min-h-11 items-center gap-2 text-sm text-ink-strong" aria-live="polite">
            @if (unsavedCount() > 0) {
              <span class="size-2 rounded-full bg-warning" aria-hidden="true"></span>
              <span data-testid="unsaved-count">{{ unsavedText() }}</span>
            }
          </p>
          <div class="flex items-center gap-3">
            <a uiButton variant="secondary" class="min-h-11" [routerLink]="cancelLink()">Cancelar</a>
            <button uiButton [loading]="isSaving()" variant="primary" class="min-h-11" type="submit" [disabled]="isSaving()">
              {{ isEditMode() ? 'Guardar cambios' : 'Crear alumno' }}
            </button>
          </div>
        </div>
      </form>
    }
  `,
})
export default class StudentForm implements LeaveGuarded {
  protected readonly formats = inject(Formats);
  public id = input<string>();

  private http = inject(HttpClient);
  private store = inject(Store);
  private router = inject(Router);
  private toasts = inject(Toast);
  private auth = inject(Auth);
  private confirmation = inject(Confirmation);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private route = inject(ActivatedRoute);

  protected readonly sections = FORM_SECTIONS;
  protected readonly codeHint = STUDENT_CODE_HINT;
  protected readonly statuses = [
    { value: 'ACTIVE', label: 'Activo' },
    { value: 'CANDIDATE', label: 'Candidato' },
    { value: 'RETIRED', label: 'Retirado' },
  ];

  public isEditMode = computed(() => !!this.id());
  public isSaving = signal(false);
  /** The section the user is in (menu highlight). */
  protected current = signal<FormSectionId>('photo');

  #model = signal<StudentFormModel>({ ...EMPTY_STUDENT_FORM });
  protected model = this.#model.asReadonly();
  /** What the server holds: the unsaved-change count compares against it. */
  #saved = signal<StudentFormModel>({ ...EMPTY_STUDENT_FORM });

  /** Refusals from the server, shown on their field while the field still holds the value that was refused. */
  #serverErrors = signal<RefusedFields>({});

  public studentForm = form(this.#model, (path) => {
    // BR .2: a new record needs every required field; an edit blocks only on what was changed or cleared.
    const blocks = (field: StudentField) => () => this.blocking().has(field);
    required(path.firstName, { message: 'Primer nombre es requerido', when: blocks('firstName') });
    required(path.fatherName, { message: 'Apellido paterno es requerido', when: blocks('fatherName') });
    required(path.documentId, { message: 'La cédula es requerida', when: blocks('documentId') });
    required(path.birthDate, { message: 'Fecha de nacimiento es requerida', when: blocks('birthDate') });
    required(path.gender, { message: 'Género es requerido', when: blocks('gender') });
    required(path.studyPlanId, { message: 'Elige un plan de estudios', when: blocks('studyPlanId') });
    required(path.classGroupId, { message: 'Elige un grupo, o marca al estudiante como candidato', when: blocks('classGroupId') });
    required(path.accessEmail, { message: 'Escribe el correo del estudiante', when: blocks('accessEmail') });
    required(path.householdId, { message: HOUSEHOLD_MISSING_MESSAGE, when: blocks('householdId') });
    email(path.accessEmail, { message: 'Ingrese un correo válido' });
    maxLength(path.accommodations, 2000, { message: 'Máximo 2000 caracteres' });
    disabled(path.createAccess, { when: () => this.isPk() || this.hasAccess() });
  });

  public groups = httpResource<GroupOption[]>(
    () => {
      const schoolId = this.store.currentSchoolId();
      return schoolId ? `/api/v1/class-groups/by-school/${schoolId}` : undefined;
    },
    { defaultValue: [] },
  );

  public studentResource = httpResource<StudentProfile | null>(() =>
    isValidId(this.id() ?? '') ? `/api/v1/students/${this.id()}` : undefined,
  );

  private sectionsMap = computed(() => this.studentResource.value()?.sections);

  /** Whether the server lets this caller change the official photo (`MANAGE_PROFILE_PHOTOS`); never for a new student. */
  public canEditPhoto = computed(() => this.isEditMode() && this.sectionsMap()?.photo === 'edit');
  /** Whether the server lets this caller record the student's image consent (FR .10). */
  public canEditConsent = computed(() => this.isEditMode() && this.sectionsMap()?.photoConsent === 'edit');
  /** The health record is edited only by who may read it in full (`VIEW_STUDENT_HEALTH`); the save never sends it otherwise. */
  public canEditHealth = computed(() =>
    this.isEditMode() ? this.sectionsMap()?.health === 'full' : this.auth.hasPermission('VIEW_STUDENT_HEALTH'),
  );
  /** Learning supports (FR .12) are written by admins only: `edit` on the profile, the admin role on create. */
  public canEditSupports = computed(() => (this.isEditMode() ? this.sectionsMap()?.supports === 'edit' : this.auth.isAdmin()));
  /** The consent as saved: starts from the profile and follows what this page records. */
  public consent = linkedSignal<PhotoConsent | null>(() => (this.studentResource.value()?.photoConsent as PhotoConsent | null | undefined) ?? null);
  /** The student's linked guardians; follows *Vincular* and *Desvincular*, which act at once and keep every unsaved edit. */
  protected linkedGuardians = linkedSignal<LinkedGuardian[]>(() => this.studentResource.value()?.parents ?? []);
  /** The linked guardians, who may be the one that answered and whose phone a contact can copy. */
  public guardians = computed<GuardianOption[]>(() =>
    this.linkedGuardians().map((p) => ({ id: p.id, name: p.name, relationship: p.relationship, phone: p.phone })),
  );
  public displayName = computed(() => this.studentResource.value()?.name ?? '');
  public photoName = computed(() => this.studentResource.value()?.name ?? '');
  public photoInitials = computed(() => this.studentResource.value()?.initials ?? '');
  protected editingAs = computed(() => {
    const viewer = this.studentResource.value()?.viewer;
    if (!this.isEditMode() || !viewer) return '';
    return `Editando como: ${VIEWER_LABELS[viewer]}${this.canEditHealth() ? '' : ' (sin permiso de salud)'}`;
  });

  /**
   * Fields the server left out of the profile this caller read (their role can't see them). They are
   * never sent back, so saving can't blank what the form never showed.
   */
  private absentFields = signal<ReadonlySet<string>>(new Set());
  /** Fields the save never sends: the absent ones, plus the supports for a caller who can't write them. */
  private unsent = computed<ReadonlySet<string>>(() =>
    this.canEditSupports() ? this.absentFields() : new Set([...this.absentFields(), 'accommodations']),
  );

  /** Whether the profile carried this field, so the form may show and save it. */
  public canEdit(field: StudentField): boolean {
    return !this.isEditMode() || !this.absentFields().has(field);
  }

  // --- Household (FR .9, BR .4): the picker on create; on edit the address and phone are the household's, saved through its endpoint ---
  /** The household chosen on create, or the one an admin moves the student to. */
  protected householdChoice = signal<HouseholdChoice | null>(null);
  /** The household's address and phone as edited; `#savedHousehold` is what the server holds. */
  protected householdEdit = signal<HouseholdDraft>(householdDraft(null));
  #savedHousehold = signal<HouseholdDraft>(householdDraft(null));
  protected householdAttempted = signal(false);
  protected householdSaveError = signal<string | null>(null);
  /** Admins change the household; on create anyone who may create students picks one. */
  protected canEditHousehold = computed(() => !this.isEditMode() || this.sectionsMap()?.household === 'edit');
  /** Admin and staff rows link and unlink guardians (the form itself is for `MANAGE_STUDENTS`). */
  protected canManageGuardians = computed(() => {
    const viewer = this.studentResource.value()?.viewer;
    return this.isEditMode() && (viewer === 'admin' || viewer === 'staff');
  });
  /** A new household to create with the save stands in for the id. */
  private householdPending = computed(() => this.householdChoice()?.kind === 'new');
  /** What is wrong with the household, shown under the search: nothing chosen on create, or a refusal. */
  protected householdError = computed(() => {
    const choice = this.householdChoice();
    if (this.householdAttempted() && !choice && this.blocking().has('householdId')) return HOUSEHOLD_MISSING_MESSAGE;
    return this.fieldError('householdId');
  });

  // --- Emergency contacts (FR .10): a list held apart from the model, saved through its own endpoint ---
  protected readonly maxContacts = MAX_CONTACTS;
  protected contacts = signal<ContactDraft[]>(contactDrafts([]));
  /** The list as the server holds it. */
  #savedContacts = signal<SavedContactList>([]);
  protected copyOpen = signal(false);
  /** Row errors show after the first save attempt, so an untouched blank row doesn't greet the user in red. */
  private contactsAttempted = signal(false);
  protected contactsError = signal<string | null>(null);
  protected canEditContacts = computed(() => !this.isEditMode() || !this.absentFields().has('emergencyContacts'));
  protected canAdd = computed(() => canAddContact(this.contacts()));
  protected canRemove = computed(() => canRemoveContact(this.contacts()));
  protected contactsAreMissing = computed(() => this.canEditContacts() && contactsMissing(this.contacts()));
  protected contactErrors = computed(() => {
    const show = this.contactsAttempted();
    return this.contacts().map((c) => (show ? contactIssues(c) : {}));
  });

  protected editContact(index: number, field: 'name' | 'relationship' | 'phone', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.contactsError.set(null);
    this.contacts.update((list) => list.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  }
  protected addContactRow(): void {
    this.contacts.update((list) => addContact(list));
    const index = this.contacts().length - 1;
    queueMicrotask(() => this.host.nativeElement.querySelector<HTMLElement>(`#contact-name-${index}`)?.focus());
  }
  protected removeContact(index: number): void {
    this.contacts.update((list) => removeContact(list, index));
  }
  protected moveContact(index: number, step: -1 | 1): void {
    this.contacts.update((list) => moveContact(list, index, step));
  }
  protected copyFromGuardian(guardian: GuardianOption): void {
    this.contacts.update((list) => copyGuardian(list, guardian));
    this.copyOpen.set(false);
  }

  // --- Health (FR .11): its own record, saved through its own endpoint after the student ---
  protected readonly kinds = HEALTH_KINDS;
  protected readonly severities = HEALTH_SEVERITIES;
  protected readonly kindLabels = KIND_LABELS;
  protected readonly severityLabels = SEVERITY_LABELS;
  protected readonly maxItems = MAX_HEALTH_ITEMS;
  protected readonly planAccept = PLAN_ACCEPT;
  protected health = signal<HealthDraft>(healthDraft(null));
  /** The record as the server holds it. */
  #savedHealth = signal<SavedHealth | null>(null);
  /** The plan file the user picked, or removed; nothing travels until the save. */
  protected planChange = signal<PlanChange>(KEEP_PLAN);
  protected healthError = signal<string | null>(null);
  protected planError = signal<string | null>(null);
  private healthAttempted = signal(false);
  protected canAddItem = computed(() => canAddHealthItem(this.health().items));
  /** The eight types, plus a legacy value the record already holds. */
  protected bloodTypeOptions = computed<string[]>(() => {
    const current = this.health().bloodType;
    return current && !(BLOOD_TYPES as readonly string[]).includes(current) ? [...BLOOD_TYPES, current] : [...BLOOD_TYPES];
  });
  protected healthIssues = computed(() => {
    const show = this.healthAttempted();
    return this.health().items.map((item) => (show ? healthItemIssues(item) : {}));
  });
  /** What the plan field says: the saved file, the picked one, or the pending removal. */
  protected planStatus = computed<{ text: string; undo?: string; remove?: boolean } | null>(() => {
    const change = this.planChange();
    if (change.kind === 'replace') return { text: `${change.file.name} (${fileSizeLabel(change.file.size, this.formats.current())}) se sube al guardar`, undo: 'Cancelar' };
    if (change.kind === 'remove') return { text: 'El plan se quitará al guardar', undo: 'Deshacer' };
    const saved = this.#savedHealth()?.emergencyPlan;
    return saved ? { text: saved.name, remove: true } : null;
  });
  private planFile: File | null = null;

  protected editBloodType(event: Event): void {
    const bloodType = (event.target as HTMLSelectElement).value;
    this.health.update((h) => ({ ...h, bloodType }));
  }
  protected editMedications(event: Event): void {
    const medications = (event.target as HTMLTextAreaElement).value;
    this.healthError.set(null);
    this.health.update((h) => ({ ...h, medications }));
  }
  protected editItem(index: number, field: 'kind' | 'name' | 'severity' | 'showInClassroom', event: Event): void {
    const target = event.target as HTMLInputElement;
    const value = field === 'showInClassroom' ? target.checked : target.value;
    this.healthError.set(null);
    this.health.update((h) => ({ ...h, items: h.items.map((item, i) => (i === index ? { ...item, [field]: value } : item)) }));
  }
  protected addItem(): void {
    this.health.update((h) => ({ ...h, items: addHealthItem(h.items) }));
    const index = this.health().items.length - 1;
    queueMicrotask(() => this.host.nativeElement.querySelector<HTMLElement>(`#health-name-${index}`)?.focus());
  }
  protected removeItem(index: number): void {
    this.health.update((h) => ({ ...h, items: removeHealthItem(h.items, index) }));
  }
  protected pickPlan(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const problem = planFileProblem(file);
    this.planError.set(problem);
    if (problem) return;
    this.planFile = file;
    this.planChange.set({ kind: 'replace', file });
  }
  protected removePlan(): void {
    this.planError.set(null);
    this.planFile = null;
    this.planChange.set({ kind: 'remove' });
  }
  protected undoPlan(): void {
    this.planError.set(null);
    this.planFile = null;
    this.planChange.set(KEEP_PLAN);
  }

  protected studentCode = computed(() => (this.isEditMode() ? (this.studentResource.value()?.studentCode ?? '') : STUDENT_CODE_PENDING));
  protected hasAccess = computed(() => !!this.studentResource.value()?.userId);
  protected accountEmail = computed(() => this.studentResource.value()?.email ?? '');
  protected article = computed(() => studentArticle(this.model().gender));

  /** The groups, with their plans for the plan select. */
  private allGroups = computed(() => this.groups.value() ?? []);
  protected planOptions = computed(() => {
    const plans = new Map<string, { id: string; name: string; level: number }>();
    for (const group of this.allGroups()) {
      const plan = group.studyPlan;
      if (plan && !plans.has(plan.id)) plans.set(plan.id, { id: plan.id, name: plan.name ?? '', level: plan.level ?? 0 });
    }
    return [...plans.values()].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  });
  protected groupOptions = computed(() => {
    const planId = this.model().studyPlanId;
    return planId ? this.allGroups().filter((g) => g.studyPlanId === planId) : [];
  });
  private selectedGroup = computed(() => this.allGroups().find((g) => g.id === this.model().classGroupId));
  /** BR .3: the selected group's plan is a PK level. */
  protected isPk = computed(() => isPkPlan(this.selectedGroup()?.studyPlan));
  protected accessChecked = computed(() => this.model().createAccess && !this.isPk() && !this.hasAccess());
  protected accessHint = computed(() =>
    this.isPk() ? 'No disponible en PK.' : 'Le enviamos un enlace de ingreso al correo que indiques. No disponible en PK.',
  );

  /** Every required field still empty: what the sections show as *Falta*, saved or not. */
  private localMissing = computed(() =>
    missingRequired(this.model(), {
      absent: this.absentFields(),
      accessChecked: this.accessChecked(),
      householdPending: this.householdPending(),
    }),
  );

  /** What stops the save: all of it on create; on edit only the fields changed or cleared (a legacy gap is a warning). */
  protected blocking = computed(
    () =>
      new Set(
        blockingRequired(this.model(), this.isEditMode() ? this.#saved() : null, {
          absent: this.absentFields(),
          accessChecked: this.accessChecked(),
          householdPending: this.householdPending(),
        }),
      ),
  );

  /** Required fields still empty, plus whatever the server refused and the user hasn't changed. */
  protected missing = computed(() => {
    const local = this.localMissing();
    const server = (Object.keys(this.#serverErrors()) as StudentField[]).filter((field) => this.fieldError(field));
    return [...new Set([...local, ...server])];
  });

  protected states = computed(() => {
    const restricted = new Set<FormSectionId>();
    if (this.isEditMode() && !this.canEditPhoto() && !this.canEditConsent()) restricted.add('photo');
    if (!this.canEditHealth()) restricted.add('health');
    if (!this.canEditContacts()) restricted.add('emergency');
    if (!this.canEditSupports()) restricted.add('supports');
    return sectionStates({ missing: this.missing(), restricted, contactsMissing: this.contactsAreMissing() });
  });

  /** FR .6: how many fields differ from what is saved. */
  protected unsavedCount = computed(
    () =>
      changedFields(this.#saved(), this.model()).length +
      choiceChanges(this.householdChoice()) +
      (this.isEditMode() && this.canEditHousehold() && !this.householdChoice() ? householdChanges(this.#savedHousehold(), this.householdEdit()) : 0) +
      (this.canEditContacts() ? contactChanges(this.#savedContacts(), this.contacts()) : 0) +
      (this.canEditHealth() ? healthChanges(this.#savedHealth(), this.health(), this.planChange()) : 0),
  );
  protected unsavedText = computed(() => unsavedLabel(this.unsavedCount()));
  protected cancelLink = computed(() => (this.isEditMode() ? ['/students', this.id()] : ['/students']));

  /** Set once the record is saved, so the redirect isn't held back by the leave confirmation. */
  private leaving = false;

  constructor() {
    // The picked household stands in the model's `householdId`; a new one has none until the save creates it.
    effect(() => {
      const choice = this.householdChoice();
      if (!choice) return;
      const householdId = choice.kind === 'existing' ? choice.household.id : '';
      untracked(() => this.#model.update((m) => (m.householdId === householdId ? m : { ...m, householdId })));
    });
    afterRenderEffect(() => {
      const student = this.studentResource.value();
      if (!student) return;
      // The household rides along with the profile only for rows that may read it, and only admins move a student.
      const absent: string[] = PROFILE_SECTION_FIELDS.filter((field) => !(field in student));
      if (student.sections.household !== 'edit') absent.push('householdId');
      this.absentFields.set(new Set(absent));
      const loaded: StudentFormModel = {
        ...EMPTY_STUDENT_FORM,
        firstName: student.firstName ?? '',
        middleName: student.middleName ?? '',
        fatherName: student.fatherName ?? '',
        motherName: student.motherName ?? '',
        preferredName: student.preferredName ?? '',
        documentId: student.documentId ?? '',
        birthDate: dateValue(student.birthDate),
        gender: student.gender ?? '',
        studyPlanId: student.classGroup?.studyPlanId ?? '',
        classGroupId: student.classGroupId ?? '',
        enrolledAt: dateValue(student.enrolledAt),
        phone: student.phone ?? '',
        enrollmentStatus: student.enrollmentStatus ?? 'ACTIVE',
        householdId: student.household?.id ?? '',
        accommodations: student.accommodations ?? '',
      };
      this.#model.set(loaded);
      this.#saved.set(loaded);
      this.#savedHousehold.set(householdDraft(student.household));
      this.householdEdit.set(householdDraft(student.household));
      this.householdChoice.set(null);
      this.householdSaveError.set(null);
      this.#savedContacts.set(student.emergencyContacts ?? []);
      this.contacts.set(contactDrafts(student.emergencyContacts));
      // Only the full record is editable; an alerts row has no form for it.
      const health = student.sections.health === 'full' ? (student.health ?? null) : null;
      this.#savedHealth.set(health);
      this.health.set(healthDraft(health));
      this.planChange.set(KEEP_PLAN);
      this.planFile = null;
      // "Agregar" on the profile opens the form at this section.
      const target = this.route.snapshot.fragment;
      if (target && FORM_SECTIONS.some((section) => `section-${section.id}` === target)) {
        queueMicrotask(() => this.goTo(target.replace('section-', '') as FormSectionId));
      }
    });
  }

  protected stateLabel(state: SectionState): string {
    return SECTION_STATE_LABELS[state];
  }

  protected stateTone(state: SectionState): string {
    return STATE_TONES[state];
  }

  protected groupLabel(group: GroupOption): string {
    const teacher = group.teacher ? [group.teacher.firstName, group.teacher.fatherName].filter(Boolean).join(' ') : '';
    return teacher ? `${group.name} · Consejero: Prof. ${teacher}` : group.name;
  }

  /** The error to show on a field: a server refusal while the field still holds the refused value. */
  protected fieldError(field: StudentField): string | null {
    const refused = this.#serverErrors()[field];
    if (refused && refused.value === this.model()[field]) return refused.message;
    // A gap the record already had is flagged, but it doesn't block saving other changes.
    return this.isEditMode() && this.localMissing().includes(field) && !this.blocking().has(field) ? (REQUIRED_MESSAGES[field] ?? null) : null;
  }

  /** Changing the plan clears a group that belongs to another plan. */
  protected onPlanChange(): void {
    const group = this.selectedGroup();
    if (group && group.studyPlanId !== this.model().studyPlanId) this.studentForm.classGroupId().value.set('');
  }

  /** The menu link: scroll to the section and move the focus to its heading so keyboard users land there. */
  protected goTo(section: FormSectionId, event?: Event): void {
    event?.preventDefault();
    this.current.set(section);
    const heading = this.host.nativeElement.querySelector<HTMLElement>(`#section-${section}-title`);
    heading?.setAttribute('tabindex', '-1');
    heading?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    heading?.focus({ preventScroll: true });
  }

  /** Leaving with unsaved changes asks first (§7); reloading or closing the tab is covered by `beforeunload`. */
  canLeave(): boolean | Observable<boolean> {
    const count = this.unsavedCount();
    if (this.leaving || count === 0) return true;
    return this.confirmation.confirm({
      title: 'Cambios sin guardar',
      message: `Tienes ${unsavedLabel(count)}. Si sales ahora, se perderán.`,
      confirmText: 'Salir sin guardar',
      cancelText: 'Seguir editando',
      severity: 'warning',
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.leaving || this.unsavedCount() === 0) return;
    event.preventDefault();
    event.returnValue = '';
  }

  /** Moves the focus to the first field with an error, in form order. */
  private focusFirstInvalid(): void {
    const invalid = new Set<StudentField>(this.missing());
    const tree = this.studentForm as unknown as Record<string, () => { invalid(): boolean }>;
    for (const field of Object.keys(FIELD_SECTIONS) as StudentField[]) {
      if (tree[field]?.().invalid()) invalid.add(field);
    }
    const first = firstInvalidField(invalid);
    if (!first) {
      this.focusFirstInvalidContact();
      return;
    }
    this.current.set(FIELD_SECTIONS[first]);
    const element = this.host.nativeElement.querySelector<HTMLElement>(`#${first}`);
    element?.focus();
  }

  /** Saves the health record (uploading a new plan first); on failure shows the reason and keeps what was typed. */
  private async saveHealth(studentId: string): Promise<boolean> {
    const plan = this.planChange();
    try {
      let uploaded: { storageKey: string; name: string } | undefined;
      if (plan.kind === 'replace' && this.planFile) {
        const file = this.planFile;
        const { uploadUrl, storageKey } = await firstValueFrom(
          this.http.post<{ uploadUrl: string; storageKey: string }>(`/api/v1/students/${studentId}/health/plan-upload-url`, {
            mimeType: file.type,
            size: file.size,
          }),
        );
        const response = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
        if (!response.ok) throw new Error('No se pudo subir el plan de emergencia.');
        uploaded = { storageKey, name: file.name };
      }
      const stored = await firstValueFrom(
        this.http.put<SavedHealth>(`/api/v1/students/${studentId}/health`, healthRequest(this.health(), plan, uploaded)),
      );
      this.#savedHealth.set(stored ?? null);
      this.health.set(healthDraft(stored));
      this.planChange.set(KEEP_PLAN);
      this.planFile = null;
      return true;
    } catch (error) {
      const { message } = mapSaveError(error);
      this.healthError.set(message);
      this.toasts.showError(healthFailedMessage(message));
      return false;
    }
  }

  /** Moves the focus to the first contact field that needs filling. */
  private focusFirstInvalidContact(): void {
    const list = this.contacts();
    const index = list.findIndex((c) => Object.keys(contactIssues(c)).length > 0);
    if (index < 0) return;
    this.current.set('emergency');
    const issues = contactIssues(list[index]);
    this.host.nativeElement.querySelector<HTMLElement>(issues.name ? `#contact-name-${index}` : `#contact-phone-${index}`)?.focus();
  }

  async onSubmit(event: Event) {
    event.preventDefault();
    this.#serverErrors.set({});
    this.contactsAttempted.set(true);
    this.healthAttempted.set(true);
    this.householdAttempted.set(true);
    this.householdSaveError.set(null);
    const choice = this.householdChoice();
    if (this.canEditHousehold() && choice?.kind === 'new' && !choiceIsComplete(choice)) {
      // BR .4: a household to create needs its name and address before anything is sent.
      this.current.set('family');
      await submit(this.studentForm, async () => undefined);
      return;
    }
    if (this.canEditHealth() && healthBlocksSubmit(this.health())) {
      // A row without a name is refused here, before anything is sent.
      this.current.set('health');
      await submit(this.studentForm, async () => undefined);
      this.host.nativeElement.querySelector<HTMLElement>(`#health-name-${this.health().items.findIndex((i) => !i.name.trim())}`)?.focus();
      return;
    }
    if (this.canEditContacts() && contactsBlockSubmit(this.isEditMode(), this.#savedContacts(), this.contacts())) {
      // BR .5: refuse before sending anything, as the other required fields do.
      this.contactsError.set(contactsRequest(this.contacts()).length ? null : CONTACTS_REQUIRED_MESSAGE);
      await submit(this.studentForm, async () => undefined);
      this.focusFirstInvalid();
      return;
    }
    const saved = await submit(this.studentForm, async () => this.save());
    if (!saved) this.focusFirstInvalid();
  }

  private async save(): Promise<void> {
    this.isSaving.set(true);
    try {
      const model = this.model();
      const request = studentRequest(model, {
        absent: this.unsent(),
        // On update only the changed fields travel, so the server checks just those.
        only: this.isEditMode() ? new Set<string>(changedFields(this.#saved(), model)) : undefined,
      });
      let studentId = this.id();
      const choice = this.householdChoice();
      if (studentId) {
        let moved: string | undefined;
        if (choice?.kind === 'new' && this.canEditHousehold()) {
          const body = createHouseholdRequest(choice).household;
          const made = await firstValueFrom(this.http.post<{ id: string }>('/api/v1/households', body));
          moved = made?.id;
        }
        await firstValueFrom(this.http.patch('/api/v1/students', { ...request, ...(moved ? { householdId: moved } : {}), id: studentId }));
      } else {
        const created = await firstValueFrom(
          this.http.post<{ id: string }>('/api/v1/students', {
            ...request,
            ...createHouseholdRequest(choice),
            emergencyContacts: contactsRequest(this.contacts()),
            organizationId: this.store.currentOrganizationId()!,
            schoolId: this.store.currentSchoolId()!,
          }),
        );
        studentId = created?.id;
      }
      // What is saved is no longer unsaved, so the redirect passes the leave check.
      this.#saved.set(model);

      // The household's address and phone are the household's own: its endpoint, after the record (the same reasoning as below).
      const householdId = this.studentResource.value()?.household?.id;
      if (this.isEditMode() && householdId && this.canEditHousehold() && !choice) {
        const changes = householdRequest(this.#savedHousehold(), this.householdEdit());
        if (Object.keys(changes).length > 0) {
          try {
            await firstValueFrom(this.http.put(`/api/v1/households/${householdId}`, changes));
            this.#savedHousehold.set(this.householdEdit());
          } catch (error) {
            const { message } = mapSaveError(error);
            this.householdSaveError.set(message ?? 'No se pudo guardar el hogar');
            this.toasts.showError(`Estudiante guardado, pero no se pudo guardar el hogar: ${message ?? 'inténtalo de nuevo'}`);
            this.leaving = false;
            this.current.set('family');
            return;
          }
        }
      }

      // On edit the list has its own endpoint. It goes after the record: the record's validation is the likelier
      // refusal, and if the list fails the record stays saved, so the toast says which half did not save.
      if (this.isEditMode() && studentId && this.canEditContacts() && contactChanges(this.#savedContacts(), this.contacts()) > 0) {
        try {
          const rows = contactsRequest(this.contacts());
          const stored = await firstValueFrom(this.http.put<SavedContactList>(`/api/v1/students/${studentId}/emergency-contacts`, rows));
          this.#savedContacts.set(stored ?? []);
        } catch (error) {
          const { message } = mapSaveError(error);
          this.contactsError.set(message);
          this.toasts.showError(contactsFailedMessage(message));
          this.focusFirstInvalidContact();
          return;
        }
      }

      // Health goes after the record and the contacts (its own endpoint). If it fails the student stays saved: on edit
      // the page stays with the message; a new student's page opens at this section so a retry doesn't create a duplicate.
      if (studentId && this.canEditHealth() && healthChanges(this.#savedHealth(), this.health(), this.planChange()) > 0) {
        if (!(await this.saveHealth(studentId))) {
          if (!this.isEditMode()) {
            this.leaving = true;
            await this.router.navigate(['/students', studentId, 'edit'], { fragment: 'section-health' });
          } else {
            this.current.set('health');
          }
          return;
        }
      }
      this.leaving = true;

      if (studentId && this.accessChecked()) {
        try {
          await firstValueFrom(this.http.post(`/api/v1/students/${studentId}/attach-user`, { email: model.accessEmail.trim() }));
          this.toasts.showSuccess('Estudiante guardado y acceso enviado');
        } catch (error) {
          const { fields, message } = mapSaveError(error);
          this.toasts.showError(`Estudiante guardado, pero no se pudo crear el acceso: ${fields.accessEmail ?? fields.createAccess ?? message ?? PK_NO_ACCESS}`);
        }
      } else {
        this.toasts.showSuccess(this.isEditMode() ? 'Alumno actualizado exitosamente' : 'Alumno creado exitosamente');
      }
      if (studentId) await this.router.navigate(['/students', studentId]);
    } catch (error: unknown) {
      this.leaving = false;
      const { fields, contacts, message } = mapSaveError(error);
      if (contacts) this.contactsError.set(contacts);
      const model = this.model();
      const refused: RefusedFields = {};
      for (const [field, text] of Object.entries(fields) as [StudentField, string][]) refused[field] = { message: text, value: model[field] };
      this.#serverErrors.set(refused);
      if (message) this.toasts.showError(message);
      this.focusFirstInvalid();
    } finally {
      this.isSaving.set(false);
    }
  }
}

/** `YYYY-MM-DD` of a stored date (noon UTC), or `''`. */
function dateValue(value: string | Date | null | undefined): string {
  return value ? new Date(value).toISOString().split('T')[0] : '';
}
