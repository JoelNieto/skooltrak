import { Breadcrumbs, Badge, Button, Card, CardBody, Confirmation, Icon, Loader, Toast, UiChoice, UiCheckbox, UiField, UiInput, UiSelect } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, effect, ElementRef, HostListener, inject, input, signal, untracked } from '@angular/core';
import { disabled, email, form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { ProfilePhotoEditor } from '../core/profile-photo-editor';
import Store from '../core/store';
import { isValidId } from '../core/validators';
import { LeaveGuarded } from '../students/student-form-leave';
import {
  absentFields,
  addEducation,
  bioCounter,
  blockingRequired,
  canAddEducation,
  changedFields,
  createRequest,
  dateValue,
  EducationDraft,
  educationBlocksSubmit,
  educationChanges,
  educationDrafts,
  educationIssues,
  educationRequest,
  EMPTY_TEACHER_FORM,
  FIELD_SECTIONS,
  firstInvalidField,
  limitErrors,
  LOCKED_HINT,
  mapSaveError,
  missingRequired,
  patchRequest,
  privateRequest,
  REQUIRED_MESSAGES,
  RoleOption,
  selfPatchRequest,
  SELF_BAR_NOTE,
  roleDescription,
  roleChoiceLabel,
  ROLE_SELF_CHANGE,
  removeEducation,
  SavedEducation,
  SECTION_STATE_LABELS,
  SectionState,
  sectionStates,
  TEACHER_FIELD_ORDER,
  TEACHER_TITLES,
  TeacherField,
  TeacherFormModel,
  TeacherSectionId,
  unsavedLabel,
  visibleSections,
  BIO_MAX,
  OFFICE_HOURS_MAX,
  EMPLOYEE_CODE_MAX,
} from './teacher-form-state';
import { OWN_PREVIEW_ROUTE } from './teacher-own';
import { isTeacherFieldEditable, TeacherPrivate, TeacherSections } from './teacher-sections';

type TeacherDetail = {
  id?: string;
  name?: string;
  initials?: string;
  title?: string | null;
  firstName?: string;
  middleName?: string | null;
  fatherName?: string;
  motherName?: string | null;
  gender?: string;
  /** The personal details; absent from the payload without `sections.private === 'full'` (PPL-003 BR .5). */
  private?: Partial<TeacherPrivate>;
  bio?: string;
  employeeCode?: string | null;
  education?: SavedEducation[];
  subjects?: { id: string; name: string }[];
  officeHours?: string | null;
  acceptsParentMessages?: boolean;
  teacherSince?: number | null;
  hiredAt?: string | null;
  user?: { email?: string; color?: string | null; roleId?: string | null };
  /** Who the caller is to this teacher; `self` on one's own record. */
  viewer?: string;
  /** What the server let this caller read; the private fields are absent from the payload without `private: 'full'`. */
  sections?: TeacherSections;
};

type RefusedFields = Partial<Record<TeacherField, { message: string; value: string | boolean }>>;

const STATE_TONES: Record<SectionState, string> = {
  complete: 'text-success',
  missing: 'text-warning',
  restricted: 'text-ink-muted',
  optional: 'text-ink-muted',
};

/**
 * The teacher form (PPL-003-S03 FR .9, .10): numbered sections with a side menu that shows each section's
 * state, a sticky bar with the unsaved-change count, and a confirmation when leaving with changes. Same shape as
 * the student form (PPL-002). The photo saves on its own; the rest saves with "Guardar cambios": the record
 * through `PATCH /teachers` (only the changed fields), the education list through `PUT …/education` and the
 * private details through `PUT …/private`, and only for a caller who can read them. The teacher editing themself
 * gets the same form without *Asignación y acceso*, and the fields only Administración changes are locked.
 */
@Component({
  selector: 'app-teacher-form',
  imports: [
    Badge,
    Breadcrumbs,
    Button,
    Card,
    CardBody,
    FormField,
    Icon,
    Loader,
    ProfilePhotoEditor,
    RouterLink,
    UiCheckbox,
    UiChoice,
    UiField,
    UiInput,
    UiSelect,
  ],
  template: `
    <ui-breadcrumbs
      [items]="
        own()
          ? [
              { label: 'Inicio', link: '/' },
              { label: 'Mi perfil', link: '/profile' },
              { label: displayName() || 'Docente', link: '/teachers/' + teacherId() },
              { label: 'Editar' },
            ]
          : isEditMode()
          ? [
              { label: 'Inicio', link: '/' },
              { label: 'Docentes', link: '/teachers' },
              { label: displayName() || 'Docente', link: '/teachers/' + id() },
              { label: 'Editar' },
            ]
          : [{ label: 'Inicio', link: '/' }, { label: 'Docentes', link: '/teachers' }, { label: 'Nuevo' }]
      "
    />

    <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">{{ isEditMode() ? (isSelfMode() ? 'Editar mi perfil' : 'Editar docente') : 'Nuevo docente' }}</h1>
      @if (isSelfMode()) {
        <!-- FR .8: leaving with unsaved changes asks first; the preview shows what is saved. -->
        <a uiButton variant="secondary" class="min-h-11" [routerLink]="previewLink" data-testid="preview-link">
          <ui-icon name="eye" /> Ver como familia
        </a>
      }
    </div>
    @if (isSelfMode()) {
      <p class="mb-4 text-sm text-ink-muted" data-testid="self-mode-note">
        Puedes actualizar tu perfil público, tu contacto y tu horario de atención. Los demás datos los administra el colegio.
      </p>
    }

    @if (isEditMode() && teacherResource.isLoading()) {
      <lib-loader />
    } @else if (own() && teacherResource.error()) {
      <p class="text-sm text-ink-muted" data-testid="no-teacher">No tienes un perfil docente.</p>
    } @else if (isEditMode() && teacherResource.hasValue() && sections()?.edit === 'none') {
      <p class="text-sm text-ink-muted" data-testid="no-edit">No tienes permiso para editar este docente.</p>
    } @else {
      <form (submit)="onSubmit($event)" novalidate>
        <div class="flex flex-wrap items-start gap-6">
          <nav
            aria-label="Secciones del formulario"
            class="w-full rounded-box border border-line bg-surface-1 p-2 lg:sticky lg:top-4 lg:w-64 lg:shrink-0"
          >
            <ul class="flex flex-col">
              @for (section of menu(); track section.id) {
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
            <!-- 1 · Foto (PPL-001 FR .8) -->
            <section uiCard id="section-photo" aria-labelledby="section-photo-title" (focusin)="current.set('photo')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-photo-title" class="text-lg/7 font-semibold text-ink-strong">{{ numberOf('photo') }} · Foto de perfil</h2>
                  <p class="text-sm text-ink-muted">{{ descriptionOf('photo') }}</p>
                </header>
                @if (!isEditMode()) {
                  <p class="text-sm text-ink-muted" data-testid="photo-pending">Podrás subir la foto cuando el registro esté creado.</p>
                } @else if (canEditPhoto()) {
                  <app-profile-photo-editor
                    kind="teachers"
                    [personId]="teacherId()!"
                    [name]="teacherResource.value()?.name ?? ''"
                    [initials]="teacherResource.value()?.initials ?? ''"
                    [color]="teacherResource.value()?.user?.color"
                  />
                } @else {
                  <p class="text-sm text-ink-muted" data-testid="photo-restricted">No tienes permiso para cambiar la foto.</p>
                }
              </div>
            </section>

            <!-- 2 · Identidad -->
            <section uiCard id="section-identity" aria-labelledby="section-identity-title" (focusin)="current.set('identity')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-identity-title" class="text-lg/7 font-semibold text-ink-strong">{{ numberOf('identity') }} · Identidad</h2>
                  <p class="text-sm text-ink-muted">{{ descriptionOf('identity') }}</p>
                </header>
                <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                  <ui-field label="Título" [field]="teacherForm.title" optional [hint]="hintFor('title', 'Se muestra antes del nombre.')">
                    <select uiSelect id="title" class="min-h-11" [formField]="teacherForm.title">
                      <option value="">Sin título</option>
                      @for (title of titles; track title) {
                        <option [value]="title">{{ title }}</option>
                      }
                    </select>
                  </ui-field>
                  <ui-field label="Primer nombre" [field]="teacherForm.firstName" [error]="fieldError('firstName')" [hint]="hintFor('firstName')">
                    <input uiInput id="firstName" type="text" autocomplete="off" class="min-h-11" [formField]="teacherForm.firstName" />
                  </ui-field>
                  <ui-field label="Segundo nombre" [field]="teacherForm.middleName" optional [hint]="hintFor('middleName')">
                    <input uiInput id="middleName" type="text" autocomplete="off" class="min-h-11" [formField]="teacherForm.middleName" />
                  </ui-field>
                  <ui-field label="Apellido paterno" [field]="teacherForm.fatherName" [error]="fieldError('fatherName')" [hint]="hintFor('fatherName')">
                    <input uiInput id="fatherName" type="text" autocomplete="off" class="min-h-11" [formField]="teacherForm.fatherName" />
                  </ui-field>
                  <ui-field label="Apellido materno" [field]="teacherForm.motherName" optional [hint]="hintFor('motherName')">
                    <input uiInput id="motherName" type="text" autocomplete="off" class="min-h-11" [formField]="teacherForm.motherName" />
                  </ui-field>
                  <ui-field label="Género" [field]="teacherForm.gender" [error]="fieldError('gender')" [hint]="hintFor('gender')">
                    <select uiSelect id="gender" class="min-h-11" [formField]="teacherForm.gender">
                      <option value="" disabled>---Seleccionar---</option>
                      <option value="MALE">Masculino</option>
                      <option value="FEMALE">Femenino</option>
                    </select>
                  </ui-field>
                </div>
              </div>
            </section>

            <!-- 3 · Perfil público -->
            <section uiCard id="section-profile" aria-labelledby="section-profile-title" (focusin)="current.set('profile')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-profile-title" class="text-lg/7 font-semibold text-ink-strong">{{ numberOf('profile') }} · Perfil público</h2>
                  <p class="text-sm text-ink-muted">{{ descriptionOf('profile') }}</p>
                </header>
                <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                  <ui-field label="Enseña desde (año)" [field]="teacherForm.teacherSince" optional>
                    <input uiInput id="teacherSince" type="number" class="min-h-11" placeholder="Ej: 2015" [formField]="teacherForm.teacherSince" />
                  </ui-field>
                </div>
                <ui-field label="Bio" [field]="teacherForm.bio" optional [error]="fieldError('bio')" hint="La ven familias y estudiantes.">
                  <textarea uiInput id="bio" rows="3" class="min-h-11" [formField]="teacherForm.bio"></textarea>
                </ui-field>
                <p
                  class="-mt-2 text-end text-xs"
                  [class]="bio().over ? 'text-error font-semibold' : 'text-ink-muted'"
                  [attr.data-tone]="bio().tone"
                  aria-live="polite"
                  data-testid="bio-counter"
                >
                  {{ bio().text }}
                </p>

                @if (isEditMode()) {
                  <div class="flex flex-col gap-2" data-testid="subjects">
                    <h3 class="text-sm font-semibold text-ink-strong">Materias</h3>
                    <div class="flex flex-wrap gap-2">
                      @for (subject of teacherResource.value()?.subjects ?? []; track subject.id) {
                        <span uiBadge tone="action">{{ subject.name }}</span>
                      } @empty {
                        <span class="text-sm text-ink-muted">Sin materias asignadas.</span>
                      }
                    </div>
                    <p class="text-xs text-ink-muted">Las materias las asigna Administración.</p>
                  </div>
                }

                <fieldset class="flex flex-col gap-3" data-testid="education">
                  <legend class="text-sm font-semibold text-ink-strong">Formación</legend>
                  @for (row of education(); track row.key; let i = $index) {
                    @let issue = educationIssueOf(row.key);
                    <div class="grid items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr))]" data-testid="education-row">
                      <ui-field label="Título" [error]="issue?.degree">
                        <input
                          uiInput
                          [id]="'education-degree-' + i"
                          type="text"
                          autocomplete="off"
                          class="min-h-11"
                          [value]="row.degree"
                          (input)="setEducation(row.key, 'degree', $any($event.target).value)"
                        />
                      </ui-field>
                      <ui-field label="Institución" optional>
                        <input
                          uiInput
                          [id]="'education-institution-' + i"
                          type="text"
                          autocomplete="off"
                          class="min-h-11"
                          [value]="row.institution"
                          (input)="setEducation(row.key, 'institution', $any($event.target).value)"
                        />
                      </ui-field>
                      <ui-field label="Año" optional [error]="issue?.year">
                        <input
                          uiInput
                          [id]="'education-year-' + i"
                          type="text"
                          inputmode="numeric"
                          autocomplete="off"
                          class="min-h-11"
                          [value]="row.year"
                          (input)="setEducation(row.key, 'year', $any($event.target).value)"
                        />
                      </ui-field>
                      <button
                        uiButton
                        variant="ghost"
                        type="button"
                        class="min-h-11 min-w-11 self-end"
                        [attr.aria-label]="'Quitar título ' + (i + 1)"
                        (click)="removeRow(row.key)"
                      >
                        <ui-icon name="trash-2" /> Quitar
                      </button>
                    </div>
                  } @empty {
                    <p class="text-sm text-ink-muted">Aún no hay títulos.</p>
                  }
                  <button uiButton variant="secondary" type="button" class="min-h-11 self-start" [disabled]="!canAddRow()" (click)="addRow()">
                    <ui-icon name="plus" /> Agregar título
                  </button>
                </fieldset>
              </div>
            </section>

            <!-- 4 · Comunicación -->
            <section uiCard id="section-communication" aria-labelledby="section-communication-title" (focusin)="current.set('communication')">
              <div uiCardBody class="gap-y-4">
                <header>
                  <h2 id="section-communication-title" class="text-lg/7 font-semibold text-ink-strong">
                    {{ numberOf('communication') }} · Comunicación
                  </h2>
                  <p class="text-sm text-ink-muted">{{ descriptionOf('communication') }}</p>
                </header>
                <ui-field
                  label="Horario de atención"
                  [field]="teacherForm.officeHours"
                  optional
                  [error]="fieldError('officeHours')"
                  hint="Máximo 120 caracteres. Solo informativo."
                >
                  <input
                    uiInput
                    id="officeHours"
                    type="text"
                    class="min-h-11"
                    placeholder="Ej: Lunes y miércoles 3:00 pm"
                    [formField]="teacherForm.officeHours"
                  />
                </ui-field>
                <ui-choice
                  label="Las familias pueden iniciar conversaciones"
                  [field]="teacherForm.acceptsParentMessages"
                  hint="Si lo apagas, solo podrán responder a mensajes tuyos. Las conversaciones abiertas siguen."
                >
                  <input uiCheckbox type="checkbox" id="acceptsParentMessages" [formField]="teacherForm.acceptsParentMessages" />
                </ui-choice>
              </div>
            </section>

            <!-- 5 · Asignación y acceso (Administración only) -->
            @if (!isSelfMode()) {
              <section uiCard id="section-access" aria-labelledby="section-access-title" (focusin)="current.set('access')">
                <div uiCardBody class="gap-y-4">
                  <header>
                    <h2 id="section-access-title" class="text-lg/7 font-semibold text-ink-strong">{{ numberOf('access') }} · Asignación y acceso</h2>
                    <p class="text-sm text-ink-muted">{{ descriptionOf('access') }}</p>
                  </header>
                  <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                    <ui-field
                      label="Correo institucional"
                      [field]="teacherForm.email"
                      [error]="fieldError('email')"
                      hint="Es su usuario para entrar a Skooltrak."
                    >
                      <input uiInput id="email" type="email" autocomplete="off" class="min-h-11" [formField]="teacherForm.email" />
                    </ui-field>
                    <ui-field label="Código de empleado" [field]="teacherForm.employeeCode" optional [error]="fieldError('employeeCode')">
                      <input uiInput id="employeeCode" type="text" autocomplete="off" class="min-h-11 font-mono" [formField]="teacherForm.employeeCode" />
                    </ui-field>
                    <ui-field label="Fecha de ingreso" [field]="teacherForm.hiredAt" optional>
                      <input uiInput id="hiredAt" type="date" class="min-h-11" [formField]="teacherForm.hiredAt" />
                    </ui-field>
                    @if (ownRecord()) {
                      <div class="flex flex-col gap-1" data-testid="own-role">
                        <span class="text-sm font-medium text-ink-strong">Rol</span>
                        <span class="flex min-h-11 items-center rounded-field border border-line bg-surface-2 px-3" id="own-role-name">{{ ownRoleName() }}</span>
                        <span class="text-xs text-ink-muted">{{ ownRoleMessage }}</span>
                      </div>
                    } @else if (canChangeRole()) {
                      <ui-field label="Rol" [field]="teacherForm.roleId" [hint]="roleHint()">
                        <select uiSelect id="roleId" class="min-h-11" [formField]="teacherForm.roleId">
                          @if (roleMissing()) {
                            <option [value]="model().roleId" disabled>Rol actual (no seleccionable aquí)</option>
                          }
                          @for (role of roles(); track role.id) {
                            <option [value]="role.id" [disabled]="role.assignable === false">{{ roleLabel(role) }}</option>
                          }
                        </select>
                      </ui-field>
                    }
                  </div>
                  @if (canChangeRole() && !ownRecord() && roles().length) {
                    <ul class="flex flex-col gap-1 text-sm text-ink-muted" aria-label="Qué añade cada rol a Docente" data-testid="role-options">
                      @for (role of roles(); track role.id) {
                        <li>
                          <strong class="font-semibold text-ink">{{ role.name }}:</strong>
                          {{ roleText(role) }}
                        </li>
                      }
                    </ul>
                  }
                  <p class="text-xs text-ink-muted">
                    El rol se elige entre Docente y los roles de la escuela, sin permisos por persona. Los permisos de cada rol se definen en
                    Roles y permisos.
                  </p>
                </div>
              </section>
            }

            <!-- 6 · Datos privados -->
            <section uiCard id="section-private" aria-labelledby="section-private-title" (focusin)="current.set('private')">
              <div uiCardBody class="gap-y-4">
                <header class="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 id="section-private-title" class="text-lg/7 font-semibold text-ink-strong">{{ numberOf('private') }} · Datos privados</h2>
                    <p class="text-sm text-ink-muted">{{ descriptionOf('private') }}</p>
                  </div>
                  <span uiBadge tone="neutral" size="sm" class="gap-1"><ui-icon name="lock" class="text-xs" /> Solo RR. HH. y la docente</span>
                </header>
                @if (canReadPrivate()) {
                  <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                    <ui-field label="Cédula" [field]="teacherForm.documentId" [error]="fieldError('documentId')" [hint]="hintFor('documentId')">
                      <input uiInput id="documentId" type="text" autocomplete="off" class="min-h-11 font-mono" [formField]="teacherForm.documentId" />
                    </ui-field>
                    <ui-field
                      label="Fecha de nacimiento"
                      [field]="teacherForm.birthDate"
                      [error]="fieldError('birthDate')"
                      [hint]="hintFor('birthDate', 'Los colegas solo ven el día y el mes.')"
                    >
                      <input uiInput id="birthDate" type="date" class="min-h-11" [formField]="teacherForm.birthDate" />
                    </ui-field>
                    <ui-field label="Teléfono" [field]="teacherForm.phoneNumber" optional>
                      <input uiInput id="phoneNumber" type="text" autocomplete="off" class="min-h-11" [formField]="teacherForm.phoneNumber" />
                    </ui-field>
                    <ui-field label="Correo personal" [field]="teacherForm.personalEmail" optional>
                      <input uiInput id="personalEmail" type="email" autocomplete="off" class="min-h-11" [formField]="teacherForm.personalEmail" />
                    </ui-field>
                    <ui-field label="Dirección" [field]="teacherForm.address" optional>
                      <input uiInput id="address" type="text" autocomplete="off" class="min-h-11" [formField]="teacherForm.address" />
                    </ui-field>
                  </div>
                  @if (isSelfMode()) {
                    <ui-choice
                      label="Mostrar mi cumpleaños a mis colegas"
                      [field]="teacherForm.shareBirthday"
                      hint="Tus colegas verán solo el día y el mes, nunca el año."
                    >
                      <input uiCheckbox type="checkbox" id="shareBirthday" [formField]="teacherForm.shareBirthday" />
                    </ui-choice>
                  } @else if (isEditMode()) {
                    <!-- Read-only: only the teacher changes it (BR-PPL-003.6); this form never sends it. -->
                    <p id="shareBirthdayReadOnly" class="text-sm text-ink-muted">
                      Cumpleaños visible para colegas: {{ model().shareBirthday ? 'Sí' : 'No' }}
                      <span class="text-xs text-ink-subtle">(solo la docente puede cambiarlo)</span>
                    </p>
                  }
                } @else {
                  <p class="text-sm text-ink-muted" data-testid="private-restricted">No tienes permiso para ver ni editar los datos privados de este docente.</p>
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
          <p class="flex min-h-11 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-strong" aria-live="polite">
            @if (unsavedCount() > 0) {
              <span class="flex items-center gap-2">
                <span class="size-2 rounded-full bg-warning" aria-hidden="true"></span>
                <span data-testid="unsaved-count">{{ unsavedText() }}</span>
              </span>
            }
            @if (isSelfMode()) {
              <span class="text-xs text-ink-muted" data-testid="self-note">{{ selfNote }}</span>
            } @else if (canReadPrivate()) {
              <span class="text-xs text-ink-muted" data-testid="private-note">Los cambios en datos privados quedan registrados.</span>
            }
          </p>
          <div class="flex items-center gap-3">
            <a uiButton variant="secondary" class="min-h-11" [routerLink]="cancelLink()">Cancelar</a>
            <button uiButton [loading]="isSaving()" variant="primary" class="min-h-11" type="submit" [disabled]="isSaving() || blocked()">
              {{ isEditMode() ? 'Guardar cambios' : 'Crear docente' }}
            </button>
          </div>
        </div>
      </form>
    }
  `,
})
export default class TeacherForm implements LeaveGuarded {
  public id = input<string>();
  /**
   * The teacher's own form (`/profile/teacher`, PPL-003-S04): loads `GET /teachers/me` and saves the public fields
   * with `PATCH /teachers/me`. Set by the route's `data`.
   */
  public own = input(false);

  private http = inject(HttpClient);
  private store = inject(Store);
  private router = inject(Router);
  private toasts = inject(Toast);
  private confirmation = inject(Confirmation);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly titles = TEACHER_TITLES;
  protected readonly previewLink = OWN_PREVIEW_ROUTE;
  protected readonly selfNote = SELF_BAR_NOTE;

  public isEditMode = computed(() => !!this.id() || this.own());
  public isSaving = signal(false);
  /** The section the user is in (menu highlight). */
  protected current = signal<TeacherSectionId>('photo');

  #model = signal<TeacherFormModel>({ ...EMPTY_TEACHER_FORM });
  protected model = this.#model.asReadonly();
  /** What the server holds: the unsaved-change count compares against it. */
  #saved = signal<TeacherFormModel>({ ...EMPTY_TEACHER_FORM });

  /** The education list as edited, and as stored. */
  protected education = signal<EducationDraft[]>([]);
  #savedEducation = signal<SavedEducation[]>([]);
  private educationAttempted = signal(false);

  /** Refusals from the server, shown on their field while the field still holds the value that was refused. */
  #serverErrors = signal<RefusedFields>({});

  public teacherResource = httpResource<TeacherDetail | null>(() => {
    if (this.own()) return '/api/v1/teachers/me';
    return isValidId(this.id() ?? '') ? `/api/v1/teachers/${this.id()}` : undefined;
  });
  /** The loaded record; `undefined` while loading and after an error (reading an errored resource throws). */
  private loaded = computed(() => (this.teacherResource.hasValue() ? (this.teacherResource.value() ?? undefined) : undefined));
  /** The record's id: from the route, or from the caller's own profile on `/profile/teacher`. */
  protected teacherId = computed(() => this.id() ?? this.loaded()?.id);

  /** What the server lets the caller do with this teacher; drives the form, not the caller's role. */
  public sections = computed(() => this.loaded()?.sections);
  public isSelfMode = computed(() => this.isEditMode() && this.sections()?.edit === 'self');
  /** Whether the caller reads (and so may edit) the private details; without it the form neither shows nor sends them (PPL-001 BR .1). */
  public canReadPrivate = computed(() => !this.isEditMode() || this.sections()?.private === 'full');
  /** Admins and MANAGE_TEACHERS (`sections.edit === 'full'`) set the role (BR .4); the new-teacher route is theirs too. */
  public canChangeRole = computed(() => !this.isSelfMode() && (!this.isEditMode() || this.sections()?.edit === 'full'));
  public canEditPhoto = computed(() => this.isEditMode() && this.sections()?.photo === 'edit');

  /** The roles of the *Rol* select (`GET /teachers/roles`): the seeded TEACHER and the school's custom roles. */
  private rolesResource = httpResource<RoleOption[]>(() => (this.canChangeRole() ? '/api/v1/teachers/roles' : undefined));
  protected roles = computed(() => (this.rolesResource.hasValue() ? (this.rolesResource.value() ?? []) : []));
  protected selectedRole = computed(() => this.roles().find((role) => role.id === this.model().roleId) ?? null);
  /** The account's current role is not one the select offers (e.g. an administrator who is also a teacher). */
  protected roleMissing = computed(() => !!this.model().roleId && this.roles().length > 0 && !this.selectedRole());
  /** Editing one's own record: the role is shown read-only (nobody changes their own role). */
  protected ownRecord = computed(() => this.isEditMode() && this.canChangeRole() && this.loaded()?.viewer === 'self');
  protected ownRoleMessage = ROLE_SELF_CHANGE;
  protected ownRoleName = computed(() => (this.selectedRole() ? this.selectedRole()!.name : 'Rol actual'));
  protected roleHint = computed(() => roleDescription(this.selectedRole()) || 'Elige el rol de su cuenta.');

  private context = computed(() => ({
    creating: !this.isEditMode(),
    self: this.isSelfMode(),
    canReadPrivate: this.canReadPrivate(),
    canChangeRole: this.canChangeRole(),
    ownRecord: this.ownRecord(),
  }));
  private absent = computed(() => absentFields(this.context()));
  /** Fields only Administración changes, in the teacher's own form: shown, disabled and marked (FR .10). */
  protected locked = computed(() => {
    const edit = this.sections()?.edit;
    if (!this.isEditMode() || edit === 'full') return new Set<TeacherField>();
    return new Set(TEACHER_FIELD_ORDER.filter((field) => !isTeacherFieldEditable(field, edit)));
  });

  /** BR .2: a new record needs every required field; an edit blocks only on what was changed or cleared. */
  private blocking = computed(
    () => new Set(blockingRequired(this.model(), this.isEditMode() ? this.#saved() : null, { absent: this.absent() })),
  );
  protected missing = computed(() => missingRequired(this.model(), { absent: this.absent(), creating: !this.isEditMode() }));

  public teacherForm = form(this.#model, (path) => {
    const blocks = (field: TeacherField) => () => this.blocking().has(field);
    required(path.firstName, { message: REQUIRED_MESSAGES.firstName, when: blocks('firstName') });
    required(path.fatherName, { message: REQUIRED_MESSAGES.fatherName, when: blocks('fatherName') });
    required(path.gender, { message: REQUIRED_MESSAGES.gender, when: blocks('gender') });
    required(path.email, { message: REQUIRED_MESSAGES.email, when: blocks('email') });
    email(path.email, { message: 'Ingrese un correo válido' });
    required(path.documentId, { message: REQUIRED_MESSAGES.documentId, when: blocks('documentId') });
    required(path.birthDate, { message: REQUIRED_MESSAGES.birthDate, when: blocks('birthDate') });
    maxLength(path.bio, BIO_MAX, { message: 'La bio admite hasta 280 caracteres.' });
    maxLength(path.officeHours, OFFICE_HOURS_MAX, { message: 'El horario admite hasta 120 caracteres.' });
    maxLength(path.employeeCode, EMPLOYEE_CODE_MAX, { message: 'El código admite hasta 40 caracteres.' });
    // The login is typed once; it can't change here afterwards.
    disabled(path.email, { when: () => this.isEditMode() });
    // The teacher editing themself changes only their own fields: the rest is locked.
    for (const field of ['firstName', 'middleName', 'fatherName', 'motherName', 'gender', 'documentId', 'birthDate'] as const) {
      disabled(path[field], { when: () => this.locked().has(field) });
    }
  });

  protected menu = computed(() => visibleSections({ self: this.isSelfMode() }));
  private numbers = computed(() => new Map(this.menu().map((section) => [section.id, section.number])));
  private descriptions = computed(() => new Map(this.menu().map((section) => [section.id, section.description])));

  /** The limits of BR .1 and the education rows: while any is broken, saving is disabled. */
  protected limits = computed(() => limitErrors(this.model()));
  protected bio = computed(() => bioCounter(this.model().bio));
  private issues = computed(() => educationIssues(this.education()));
  protected blocked = computed(() => Object.keys(this.limits()).length > 0 || educationBlocksSubmit(this.education()));

  protected states = computed(() => {
    const restricted = new Set<TeacherSectionId>();
    if (this.isEditMode() && !this.canEditPhoto()) restricted.add('photo');
    if (!this.canReadPrivate()) restricted.add('private');
    const invalid = new Set<TeacherSectionId>();
    for (const field of Object.keys(this.limits()) as TeacherField[]) invalid.add(FIELD_SECTIONS[field]);
    for (const field of Object.keys(this.#serverErrors()) as TeacherField[]) if (this.fieldError(field)) invalid.add(FIELD_SECTIONS[field]);
    if (this.issues().length) invalid.add('profile');
    return sectionStates({ missing: this.missing(), restricted, invalid });
  });

  /** FR .9: how many fields and education rows differ from what is saved. */
  protected unsavedCount = computed(() => {
    const absent = this.absent();
    const fields = changedFields(this.#saved(), this.model()).filter((field) => !absent.has(field) && !(this.isEditMode() && field === 'email'));
    return fields.length + educationChanges(this.#savedEducation(), this.education());
  });
  protected unsavedText = computed(() => unsavedLabel(this.unsavedCount()));
  protected cancelLink = computed(() => (this.isEditMode() ? ['/teachers', this.teacherId()] : ['/teachers']));
  protected displayName = computed(() => {
    const t = this.loaded();
    return t ? [t.firstName, t.fatherName].filter(Boolean).join(' ') : '';
  });

  /** Set once the record is saved, so the redirect isn't held back by the leave confirmation. */
  private leaving = false;

  constructor() {
    afterRenderEffect(() => {
      const teacher = this.loaded();
      if (!teacher) return;
      const loaded: TeacherFormModel = {
        ...EMPTY_TEACHER_FORM,
        title: teacher.title ?? '',
        firstName: teacher.firstName ?? '',
        middleName: teacher.middleName ?? '',
        fatherName: teacher.fatherName ?? '',
        motherName: teacher.motherName ?? '',
        gender: teacher.gender ?? '',
        teacherSince: teacher.teacherSince?.toString() ?? '',
        bio: teacher.bio ?? '',
        officeHours: teacher.officeHours ?? '',
        acceptsParentMessages: teacher.acceptsParentMessages ?? true,
        email: teacher.user?.email ?? '',
        employeeCode: teacher.employeeCode ?? '',
        hiredAt: dateValue(teacher.hiredAt),
        roleId: teacher.user?.roleId ?? '',
        documentId: teacher.private?.documentId ?? '',
        birthDate: dateValue(teacher.private?.birthDate),
        phoneNumber: teacher.private?.phoneNumber ?? '',
        personalEmail: teacher.private?.personalEmail ?? '',
        address: teacher.private?.address ?? '',
        shareBirthday: teacher.private?.shareBirthday ?? false,
      };
      this.#model.set(loaded);
      this.#saved.set(loaded);
      this.#savedEducation.set(teacher.education ?? []);
      this.education.set(educationDrafts(teacher.education));
    });
    // A new teacher starts with the seeded TEACHER role (the first option); it is not an unsaved change.
    effect(() => {
      const first = this.roles()[0];
      if (this.isEditMode() || !first) return;
      untracked(() => {
        if (this.#model().roleId) return;
        this.#model.update((m) => ({ ...m, roleId: first.id }));
        this.#saved.update((m) => ({ ...m, roleId: first.id }));
      });
    });
  }

  protected numberOf(id: TeacherSectionId): number {
    return this.numbers().get(id) ?? 0;
  }

  protected descriptionOf(id: TeacherSectionId): string {
    return this.descriptions().get(id) ?? '';
  }

  protected stateLabel(state: SectionState): string {
    return SECTION_STATE_LABELS[state];
  }

  protected stateTone(state: SectionState): string {
    return STATE_TONES[state];
  }

  protected roleLabel(role: RoleOption): string {
    return roleChoiceLabel(role);
  }

  protected roleText(role: RoleOption): string {
    return roleDescription(role);
  }

  /** *"Pide el cambio a RR. HH."* on a field only Administración changes, else the field's own hint. */
  protected hintFor(field: TeacherField, fallback?: string): string | undefined {
    return this.locked().has(field) ? LOCKED_HINT : fallback;
  }

  /** The error to show on a field: a server refusal while the field still holds the refused value, or an over-limit value. */
  protected fieldError(field: TeacherField): string | null {
    const refused = this.#serverErrors()[field];
    if (refused && refused.value === this.model()[field]) return refused.message;
    return this.limits()[field] ?? null;
  }

  protected educationIssueOf(key: number) {
    const issue = this.issues().find((i) => i.key === key);
    // A row is flagged once a save was tried or it has something typed in it.
    const touched = this.educationAttempted() || this.education().some((row) => row.key === key && (row.year || row.institution));
    return touched ? issue : undefined;
  }

  protected canAddRow(): boolean {
    return canAddEducation(this.education());
  }

  protected addRow(): void {
    this.education.update((rows) => addEducation(rows));
  }

  protected removeRow(key: number): void {
    this.education.update((rows) => removeEducation(rows, key));
  }

  protected setEducation(key: number, field: 'degree' | 'institution' | 'year', value: string): void {
    this.education.update((rows) => rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  }

  /** The menu link: scroll to the section and move the focus to its heading so keyboard users land there. */
  protected goTo(section: TeacherSectionId, event?: Event): void {
    event?.preventDefault();
    this.current.set(section);
    const heading = this.host.nativeElement.querySelector<HTMLElement>(`#section-${section}-title`);
    heading?.setAttribute('tabindex', '-1');
    heading?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    heading?.focus({ preventScroll: true });
  }

  /** Leaving with unsaved changes asks first; reloading or closing the tab is covered by `beforeunload`. */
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
    const invalid = new Set<TeacherField>([...this.missing(), ...(Object.keys(this.limits()) as TeacherField[])]);
    const tree = this.teacherForm as unknown as Record<string, () => { invalid(): boolean }>;
    for (const field of TEACHER_FIELD_ORDER) {
      if (tree[field]?.().invalid() || this.fieldError(field)) invalid.add(field);
    }
    const first = firstInvalidField(invalid);
    if (!first) return;
    this.current.set(FIELD_SECTIONS[first]);
    this.host.nativeElement.querySelector<HTMLElement>(`#${first}`)?.focus();
  }

  async onSubmit(event: Event) {
    event.preventDefault();
    this.#serverErrors.set({});
    this.educationAttempted.set(true);
    if (this.blocked()) {
      // BR .1 and the education rules: refuse before sending anything.
      await submit(this.teacherForm, async () => undefined);
      this.focusFirstInvalid();
      return;
    }
    const saved = await submit(this.teacherForm, async () => this.save());
    if (!saved) this.focusFirstInvalid();
  }

  private async save(): Promise<void> {
    this.isSaving.set(true);
    try {
      if (this.isEditMode()) await this.saveEdit();
      else await this.saveNew();
    } finally {
      this.isSaving.set(false);
    }
  }

  /** Edit: only the changed fields travel, to the endpoint each belongs to. A step that fails leaves the others' result saved. */
  private async saveEdit(): Promise<void> {
    const id = this.teacherId()!;
    const model = this.model();
    const absent = this.absent();
    const locked = this.locked();
    try {
      if (this.own()) {
        // The public fields go to `PATCH /teachers/me`: only the BR .2 whitelist, nothing else.
        const own = selfPatchRequest(this.#saved(), model);
        if (own) {
          await firstValueFrom(this.http.patch('/api/v1/teachers/me', own));
          this.markSaved(Object.keys(own) as TeacherField[], model);
        }
      } else {
        const patch = patchRequest(id, this.#saved(), model, absent, locked);
        if (patch) {
          await firstValueFrom(this.http.patch('/api/v1/teachers', patch));
          this.markSaved(Object.keys(patch).filter((key) => key !== 'id') as TeacherField[], model);
        }
      }
      if (educationChanges(this.#savedEducation(), this.education()) > 0) {
        const stored = await firstValueFrom(this.http.put<SavedEducation[]>(`/api/v1/teachers/${id}/education`, { education: educationRequest(this.education()) }));
        this.#savedEducation.set(stored ?? []);
        this.education.set(educationDrafts(stored ?? []));
      }
      // Datos privados save only for a caller who can read them (the form holds nothing of them otherwise).
      const priv = this.canReadPrivate() ? privateRequest(this.#saved(), model, absent, locked) : null;
      if (priv) {
        await firstValueFrom(this.http.put(`/api/v1/teachers/${id}/private`, priv));
        this.markSaved(Object.keys(priv) as TeacherField[], model);
      }
    } catch (error) {
      this.showError(error);
      return;
    }
    this.toasts.showSuccess(this.isSelfMode() ? 'Perfil actualizado' : 'Docente actualizado exitosamente');
    this.leaving = true;
    this.router.navigate(['/teachers', id]);
  }

  /** Create: the record first (the private details travel with it), then what needs its id: office hours and education. */
  private async saveNew(): Promise<void> {
    const model = this.model();
    let created: { id?: string } | null;
    try {
      created = await firstValueFrom(
        this.http.post<{ id: string }>('/api/v1/teachers', {
          ...createRequest(model, this.absent()),
          organizationId: this.store.currentOrganizationId()!,
        }),
      );
    } catch (error) {
      this.showError(error);
      return;
    }
    const id = created?.id;
    if (!id) return;
    try {
      if (model.officeHours.trim() || !model.acceptsParentMessages) {
        await firstValueFrom(this.http.patch('/api/v1/teachers', { id, officeHours: model.officeHours, acceptsParentMessages: model.acceptsParentMessages }));
      }
      if (educationRequest(this.education()).length) {
        await firstValueFrom(this.http.put(`/api/v1/teachers/${id}/education`, { education: educationRequest(this.education()) }));
      }
    } catch (error) {
      this.toasts.showError(`El docente se creó, pero no se guardaron todos sus datos: ${mapSaveError(error).message}`);
      this.leaving = true;
      this.router.navigate(['/teachers', id, 'edit']);
      return;
    }
    this.toasts.showSuccess('Docente creado exitosamente');
    this.leaving = true;
    this.router.navigate(['/teachers', id]);
  }

  /** The fields the server accepted are the saved baseline from now on. */
  private markSaved(fields: TeacherField[], model: TeacherFormModel): void {
    this.#saved.update((saved) => ({ ...saved, ...Object.fromEntries(fields.map((field) => [field, model[field]])) }));
  }

  /** A refusal on a field lands on it (the code in use, BR .3); anything else is a message. */
  private showError(error: unknown): void {
    const { fields, message } = mapSaveError(error);
    const model = this.model();
    const refused: RefusedFields = {};
    for (const [field, text] of Object.entries(fields) as [TeacherField, string][]) refused[field] = { message: text, value: model[field] };
    this.#serverErrors.set(refused);
    if (message) this.toasts.showError(message);
  }
}
