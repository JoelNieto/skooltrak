import { Breadcrumbs, Button, Card, CardBody, Confirmation, Icon, Loader, Toast, UiCheckbox, UiChoice, UiField, UiInput, UiSelect } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, ElementRef, HostListener, inject, input, linkedSignal, signal } from '@angular/core';
import { disabled, email, form, FormField, required, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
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
import { LeaveGuarded } from './student-form-leave';
import { StudentProfile, StudentViewer } from './student-layout';

/** A group as `GET /class-groups/by-school/:id` returns it. */
interface GroupOption {
  id: string;
  name: string;
  studyPlanId: string;
  studyPlan?: (PlanNames & { id: string; level?: number }) | null;
  teacher?: { firstName?: string; fatherName?: string } | null;
}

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
                <div class="flex flex-col gap-2">
                  <h3 class="text-sm font-semibold text-ink-strong">Acudientes vinculados</h3>
                  @if (!isEditMode()) {
                    <p class="text-sm text-ink-muted">Vincula a los acudientes desde su ficha una vez creado el estudiante.</p>
                  } @else if (guardians().length) {
                    <ul class="divide-y divide-line text-sm" data-testid="guardians">
                      @for (guardian of guardians(); track guardian.id) {
                        <li class="flex min-h-11 items-center justify-between gap-3 py-2">
                          <span class="text-ink">{{ guardian.name }}</span>
                          <span class="text-ink-muted">{{ guardian.relationship }}</span>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="text-sm text-ink-muted">El estudiante no tiene acudientes vinculados.</p>
                  }
                  <a class="link link-primary inline-flex min-h-11 items-center text-sm" routerLink="/parents">Ir a acudientes</a>
                </div>
                @if (canEdit('address')) {
                  <ui-field label="Dirección" [field]="studentForm.address" optional>
                    <input uiInput id="address" type="text" autocomplete="off" class="min-h-11" [formField]="studentForm.address" />
                  </ui-field>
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
                @if (canEdit('emergencyContactName')) {
                  <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                    <ui-field label="Nombre del contacto" [field]="studentForm.emergencyContactName" optional>
                      <input uiInput id="emergencyContactName" type="text" autocomplete="off" class="min-h-11" [formField]="studentForm.emergencyContactName" />
                    </ui-field>
                    <ui-field label="Teléfono de emergencia" [field]="studentForm.emergencyContactPhone" optional>
                      <input uiInput id="emergencyContactPhone" type="tel" autocomplete="off" class="min-h-11" [formField]="studentForm.emergencyContactPhone" />
                    </ui-field>
                  </div>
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
                    <ui-field label="Tipo de sangre" [field]="studentForm.bloodType" optional>
                      <select uiSelect id="bloodType" class="min-h-11" [formField]="studentForm.bloodType">
                        <option value="">---Seleccionar---</option>
                        @for (type of bloodTypes; track type) {
                          <option [value]="type">{{ type }}</option>
                        }
                      </select>
                    </ui-field>
                    <ui-field label="Alergias" [field]="studentForm.allergies" optional>
                      <input uiInput id="allergies" type="text" class="min-h-11" placeholder="Ej: Penicilina, maní, etc." [formField]="studentForm.allergies" />
                    </ui-field>
                    <ui-field class="col-span-full" label="Notas médicas" [field]="studentForm.medicalNotes" optional>
                      <textarea
                        uiInput
                        id="medicalNotes"
                        rows="3"
                        placeholder="Condiciones médicas, medicamentos, etc."
                        [formField]="studentForm.medicalNotes"
                      ></textarea>
                    </ui-field>
                  </div>
                } @else {
                  <div class="flex items-start gap-3 rounded-box bg-surface-2 p-4" data-testid="health-locked">
                    <ui-icon name="lock" class="mt-0.5 text-lg text-ink-muted" />
                    <div class="flex flex-col gap-1">
                      <p class="text-sm font-semibold text-ink-strong">No tienes permiso para ver ni editar la salud del estudiante</p>
                      <p class="text-sm text-ink-muted">
                        Enfermería completa esta sección. Las alertas para el aula se verán en el perfil cuando las registren.
                      </p>
                    </div>
                  </div>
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
  public id = input<string>();

  private http = inject(HttpClient);
  private store = inject(Store);
  private router = inject(Router);
  private toasts = inject(Toast);
  private auth = inject(Auth);
  private confirmation = inject(Confirmation);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly sections = FORM_SECTIONS;
  protected readonly codeHint = STUDENT_CODE_HINT;
  protected readonly statuses = [
    { value: 'ACTIVE', label: 'Activo' },
    { value: 'CANDIDATE', label: 'Candidato' },
    { value: 'RETIRED', label: 'Retirado' },
  ];
  protected readonly bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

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
    email(path.accessEmail, { message: 'Ingrese un correo válido' });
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
  /** The consent as saved: starts from the profile and follows what this page records. */
  public consent = linkedSignal<PhotoConsent | null>(() => (this.studentResource.value()?.photoConsent as PhotoConsent | null | undefined) ?? null);
  /** The student's linked guardians, who may be the one that answered. */
  public guardians = computed(() =>
    (this.studentResource.value()?.parents ?? []).map((p) => ({ id: p.id, name: p.name, relationship: p.relationship })),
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

  /** Whether the profile carried this field, so the form may show and save it. */
  public canEdit(field: StudentField): boolean {
    return !this.isEditMode() || !this.absentFields().has(field);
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
    missingRequired(this.model(), { absent: this.absentFields(), accessChecked: this.accessChecked() }),
  );

  /** What stops the save: all of it on create; on edit only the fields changed or cleared (a legacy gap is a warning). */
  protected blocking = computed(
    () =>
      new Set(
        blockingRequired(this.model(), this.isEditMode() ? this.#saved() : null, {
          absent: this.absentFields(),
          accessChecked: this.accessChecked(),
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
    return sectionStates({ missing: this.missing(), restricted });
  });

  /** FR .6: how many fields differ from what is saved. */
  protected unsavedCount = computed(() => changedFields(this.#saved(), this.model()).length);
  protected unsavedText = computed(() => unsavedLabel(this.unsavedCount()));
  protected cancelLink = computed(() => (this.isEditMode() ? ['/students', this.id()] : ['/students']));

  /** Set once the record is saved, so the redirect isn't held back by the leave confirmation. */
  private leaving = false;

  constructor() {
    afterRenderEffect(() => {
      const student = this.studentResource.value();
      if (!student) return;
      this.absentFields.set(new Set(PROFILE_SECTION_FIELDS.filter((field) => !(field in student))));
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
        address: student.address ?? '',
        emergencyContactName: student.emergencyContactName ?? '',
        emergencyContactPhone: student.emergencyContactPhone ?? '',
        bloodType: student.bloodType ?? '',
        allergies: student.allergies ?? '',
        medicalNotes: student.medicalNotes ?? '',
      };
      this.#model.set(loaded);
      this.#saved.set(loaded);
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
  protected goTo(section: FormSectionId, event: Event): void {
    event.preventDefault();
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
    if (!first) return;
    this.current.set(FIELD_SECTIONS[first]);
    const element = this.host.nativeElement.querySelector<HTMLElement>(`#${first}`);
    element?.focus();
  }

  async onSubmit(event: Event) {
    event.preventDefault();
    this.#serverErrors.set({});
    const saved = await submit(this.studentForm, async () => this.save());
    if (!saved) this.focusFirstInvalid();
  }

  private async save(): Promise<void> {
    this.isSaving.set(true);
    try {
      const model = this.model();
      const request = studentRequest(model, {
        absent: this.absentFields(),
        canEditHealth: this.canEditHealth(),
        // On update only the changed fields travel, so the server checks just those.
        only: this.isEditMode() ? new Set<string>(changedFields(this.#saved(), model)) : undefined,
      });
      let studentId = this.id();
      if (studentId) {
        await firstValueFrom(this.http.patch('/api/v1/students', { ...request, id: studentId }));
      } else {
        const created = await firstValueFrom(
          this.http.post<{ id: string }>('/api/v1/students', {
            ...request,
            organizationId: this.store.currentOrganizationId()!,
            schoolId: this.store.currentSchoolId()!,
          }),
        );
        studentId = created?.id;
      }
      // What is saved is no longer unsaved, so the redirect passes the leave check.
      this.#saved.set(model);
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
      const { fields, message } = mapSaveError(error);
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
