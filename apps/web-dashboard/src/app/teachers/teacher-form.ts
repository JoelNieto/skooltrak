import { Breadcrumbs, Button, Card, CardBody, Loader, Toast, UiCheckbox, UiField, UiInput, UiSelect } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, inject, input, signal } from '@angular/core';
import { disabled, email, form, FormField, required, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ProfilePhotoEditor } from '../core/profile-photo-editor';
import Store from '../core/store';
import { isValidId } from '../core/validators';
import { isTeacherFieldEditable, TEACHER_SELF_FIELDS, TEACHER_SELF_PRIVATE_FIELDS, TeacherPrivate, TeacherSections } from './teacher-sections';

type TeacherDetail = {
  id?: string;
  name?: string;
  initials?: string;
  firstName?: string;
  middleName?: string;
  fatherName?: string;
  motherName?: string;
  gender?: string;
  /** The personal details; absent from the payload without `sections.private === 'full'` (PPL-003 BR .5). */
  private?: Partial<TeacherPrivate>;
  about?: string;
  officeHours?: string | null;
  acceptsParentMessages?: boolean;
  teacherSince?: number | null;
  memberSince?: string;
  user?: { email?: string; color?: string | null };
  /** What the server let this caller read; the private fields are absent from the payload without `private: 'full'`. */
  sections?: TeacherSections;
};

interface TeacherFormData {
  firstName: string;
  middleName: string;
  fatherName: string;
  motherName: string;
  documentId: string;
  email: string;
  birthDate: string;
  gender: string;
  address: string;
  phoneNumber: string;
  personalEmail: string;
  shareBirthday: boolean;
  about: string;
  officeHours: string;
  acceptsParentMessages: boolean;
  teacherSince: string;
  memberSince: string;
}

@Component({
  selector: 'app-teacher-form',
  imports: [
    Breadcrumbs,
    Card,
    CardBody,
    UiCheckbox,
    UiField,
    UiInput,
    UiSelect,
    Button,
    FormField,
    RouterLink,
    Loader,
    ProfilePhotoEditor,
  ],
  template: `
    <ui-breadcrumbs
      [items]="[
        { label: 'Inicio', link: '/' },
        { label: 'Docentes', link: '/teachers' },
        { label: isEditMode() ? (isSelfMode() ? 'Editar mi perfil' : 'Editar') : 'Nuevo' },
      ]"
    />

    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-semibold">
        {{ isEditMode() ? (isSelfMode() ? 'Editar mi perfil' : 'Editar Docente') : 'Nuevo Docente' }}
      </h1>
    </div>
    @if (isSelfMode()) {
      <p class="mb-4 text-sm text-ink-muted" data-testid="self-mode-note">
        Puedes actualizar tu contacto, tu información profesional y tu horario de atención. Los demás datos los
        administra el colegio.
      </p>
    }

    @if (isEditMode() && teacherResource.isLoading()) {
      <lib-loader />
    } @else if (isEditMode() && teacherResource.hasValue() && sections()?.edit === 'none') {
      <p class="text-sm text-ink-muted" data-testid="no-edit">No tienes permiso para editar este docente.</p>
    } @else {
      <form (submit)="onSubmit($event)" novalidate="novalidate">
        <div class="flex flex-col gap-6 divide-y divide-line">
          @if (canEditPhoto()) {
            <!-- Photo (PPL-001 FR .8) -->
            <div class="sm:grid sm:grid-cols-4 sm:gap-4 pb-8">
              <div class="mb-4">
                <h2 class="text-lg/7 font-semibold text-ink-strong">Foto</h2>
                <p class="mt-1 text-sm text-ink-muted">La foto del docente se muestra en su perfil y en las listas.</p>
              </div>
              <div class="sm:col-span-3">
                <div uiCard>
                  <div uiCardBody>
                    <app-profile-photo-editor
                      kind="teachers"
                      [personId]="id()!"
                      [name]="teacherResource.value()?.name ?? ''"
                      [initials]="teacherResource.value()?.initials ?? ''"
                      [color]="teacherResource.value()?.user?.color"
                    />
                  </div>
                </div>
              </div>
            </div>
          }
          <!-- Personal Information Section -->
          <div class="sm:grid sm:grid-cols-4 sm:gap-4 pb-8">
            <div class="mb-4">
              <h2 class="text-lg/7 font-semibold text-ink-strong">Datos Personales</h2>
              <p class="mt-1 text-sm text-ink-muted">Información personal del docente.</p>
            </div>
            <div class="sm:col-span-3">
              <div uiCard>
                <div uiCardBody class="gap-y-4">
                  <div class="sm:grid sm:grid-cols-6 sm:gap-4">
                    <ui-field label="Primer nombre" [field]="teacherForm.firstName" class="col-span-3">
                      <input uiInput id="firstName" type="text" [formField]="teacherForm.firstName" />
                    </ui-field>
                    <ui-field label="Segundo nombre" [field]="teacherForm.middleName" optional class="col-span-3">
                      <input uiInput id="middleName" type="text" [formField]="teacherForm.middleName" />
                    </ui-field>
                    <ui-field label="Apellido paterno" [field]="teacherForm.fatherName" class="col-span-3">
                      <input uiInput id="fatherName" type="text" [formField]="teacherForm.fatherName" />
                    </ui-field>
                    <ui-field label="Apellido materno" [field]="teacherForm.motherName" optional class="col-span-3">
                      <input uiInput id="motherName" type="text" [formField]="teacherForm.motherName" />
                    </ui-field>
                    @if (canEditPrivate()) {
                      <ui-field label="Nro. documento" [field]="teacherForm.documentId" class="col-span-2">
                        <input uiInput id="documentId" type="text" [formField]="teacherForm.documentId" />
                      </ui-field>
                      <ui-field label="Fecha de nacimiento" [field]="teacherForm.birthDate" class="col-span-2">
                        <input uiInput id="birthDate" type="date" [formField]="teacherForm.birthDate" />
                      </ui-field>
                    }
                    <ui-field label="Género" [field]="teacherForm.gender" class="col-span-2">
                      <select uiSelect id="gender" [formField]="teacherForm.gender">
                        <option value="" disabled>---Seleccionar---</option>
                        <option value="MALE">Masculino</option>
                        <option value="FEMALE">Femenino</option>
                      </select>
                    </ui-field>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Contact Information Section -->
          <div class="sm:grid sm:grid-cols-4 sm:gap-4 pb-8 pt-6">
            <div class="mb-4">
              <h2 class="text-lg/7 font-semibold text-ink-strong">Contacto</h2>
              <p class="mt-1 text-sm text-ink-muted">Información de contacto del docente.</p>
            </div>
            <div class="sm:col-span-3">
              <div uiCard>
                <div uiCardBody class="gap-y-4">
                  <div class="sm:grid sm:grid-cols-6 sm:gap-4">
                    <ui-field label="Correo institucional" [field]="teacherForm.email" class="col-span-3">
                      <input uiInput id="email" type="email" [formField]="teacherForm.email" />
                    </ui-field>
                    @if (canEditPrivate()) {
                      <ui-field label="Correo personal" [field]="teacherForm.personalEmail" optional class="col-span-3">
                        <input uiInput id="personalEmail" type="email" [formField]="teacherForm.personalEmail" />
                      </ui-field>
                      <ui-field label="Teléfono" [field]="teacherForm.phoneNumber" optional class="col-span-3">
                        <input uiInput id="phoneNumber" type="text" [formField]="teacherForm.phoneNumber" />
                      </ui-field>
                      <ui-field label="Dirección" [field]="teacherForm.address" optional class="col-span-3">
                        <input uiInput id="address" type="text" [formField]="teacherForm.address" />
                      </ui-field>
                      @if (isSelfMode()) {
                        <label class="col-span-6 flex items-center gap-2 text-sm text-ink">
                          <input uiCheckbox type="checkbox" id="shareBirthday" [formField]="teacherForm.shareBirthday" />
                          Mostrar mi cumpleaños a mis colegas
                        </label>
                        <p class="col-span-6 -mt-2 text-xs text-ink-subtle">
                          Tus colegas verán solo el día y el mes, nunca el año.
                        </p>
                      } @else if (isEditMode()) {
                        <!-- Read-only: only the teacher changes it (BR-PPL-003.6); this form never sends it. -->
                        <p id="shareBirthdayReadOnly" class="col-span-6 text-sm text-ink-muted">
                          Cumpleaños visible para colegas: {{ teacherForm.shareBirthday().value() ? 'Sí' : 'No' }}
                          <span class="text-xs text-ink-subtle">(solo la docente puede cambiarlo)</span>
                        </p>
                      }
                    }
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Professional Information Section -->
          <div class="sm:grid sm:grid-cols-4 sm:gap-4 pb-8 pt-6">
            <div class="mb-4">
              <h2 class="text-lg/7 font-semibold text-ink-strong">Información Profesional</h2>
              <p class="mt-1 text-sm text-ink-muted">Datos profesionales y de trayectoria.</p>
            </div>
            <div class="sm:col-span-3">
              <div uiCard>
                <div uiCardBody class="gap-y-4">
                  <div class="sm:grid sm:grid-cols-6 sm:gap-4">
                    <ui-field
                      label="Docente desde (año)"
                      [field]="teacherForm.teacherSince"
                      optional
                      class="col-span-3"
                    >
                      <input
                        uiInput
                        id="teacherSince"
                        type="number"
                        [formField]="teacherForm.teacherSince"
                        placeholder="Ej: 2015"
                      />
                    </ui-field>
                    <ui-field label="Miembro desde" [field]="teacherForm.memberSince" optional class="col-span-3">
                      <input uiInput id="memberSince" type="date" [formField]="teacherForm.memberSince" />
                    </ui-field>
                    @if (isEditMode()) {
                      <ui-field label="Horario de atención" [field]="teacherForm.officeHours" optional class="col-span-3">
                        <input
                          uiInput
                          id="officeHours"
                          type="text"
                          [formField]="teacherForm.officeHours"
                          placeholder="Ej: Lunes y miércoles 3:00 pm"
                        />
                      </ui-field>
                      <label class="col-span-3 flex items-center gap-2 text-sm text-ink">
                        <input uiCheckbox type="checkbox" id="acceptsParentMessages" [formField]="teacherForm.acceptsParentMessages" />
                        Aceptar mensajes de acudientes
                      </label>
                    }
                    <ui-field label="Acerca de" [field]="teacherForm.about" optional class="col-span-6">
                      <textarea
                        uiInput
                        id="about"
                        [formField]="teacherForm.about"
                        rows="4"
                        placeholder="Biografía breve, especialidades, intereses..."
                      ></textarea>
                    </ui-field>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Form Actions -->
        <div class="flex justify-end gap-3 my-6 pt-6 border-t border-line">
          <a uiButton variant="ghost" routerLink="/teachers">Cancelar</a>
          <button uiButton [loading]="isSaving()" variant="primary" type="submit" [disabled]="isSaving()">
            {{ isEditMode() ? 'Guardar cambios' : 'Crear docente' }}
          </button>
        </div>
      </form>
    }
  `,
})
export default class TeacherForm {
  public id = input<string>();

  private http = inject(HttpClient);
  private store = inject(Store);
  private router = inject(Router);
  private toasts = inject(Toast);

  public isEditMode = computed(() => !!this.id());
  public isSaving = signal(false);

  #teacherModel = signal<TeacherFormData>({
    firstName: '',
    middleName: '',
    fatherName: '',
    motherName: '',
    documentId: '',
    email: '',
    birthDate: '',
    gender: '',
    address: '',
    phoneNumber: '',
    personalEmail: '',
    shareBirthday: false,
    about: '',
    officeHours: '',
    acceptsParentMessages: true,
    teacherSince: '',
    memberSince: '',
  });

  public teacherForm = form(this.#teacherModel, (schemaPath) => {
    required(schemaPath.firstName, { message: 'Primer nombre es requerido' });
    required(schemaPath.fatherName, { message: 'Apellido paterno es requerido' });
    required(schemaPath.documentId, { message: 'Nro. documento es requerido', when: () => this.canEditPrivate() });
    required(schemaPath.email, { message: 'Correo electrónico es requerido' });
    email(schemaPath.email, { message: 'Ingrese un correo válido' });
    required(schemaPath.birthDate, { message: 'Fecha de nacimiento es requerida', when: () => this.canEditPrivate() });
    required(schemaPath.gender, { message: 'Género es requerido' });
    disabled(schemaPath.email, { when: () => this.isEditMode() });
    // The teacher editing themself changes only their own fields (`sections.edit === 'self'`).
    for (const field of ['firstName', 'middleName', 'fatherName', 'motherName', 'documentId', 'birthDate', 'gender', 'memberSince'] as const) {
      disabled(schemaPath[field], { when: () => this.isEditMode() && !isTeacherFieldEditable(field, this.sections()?.edit) });
    }
  });

  /** What the server lets the caller do with this teacher; drives the form, not the caller's role. */
  public sections = computed(() => this.teacherResource.value()?.sections);
  public isSelfMode = computed(() => this.isEditMode() && this.sections()?.edit === 'self');

  public teacherResource = httpResource<TeacherDetail | null>(() =>
    isValidId(this.id() ?? '') ? `/api/v1/teachers/${this.id()}` : undefined,
  );

  /** Whether the server lets this caller change the photo (the teacher, admins, photo managers). */
  public canEditPhoto = computed(() => this.isEditMode() && this.teacherResource.value()?.sections?.photo === 'edit');

  /**
   * Whether the caller reads (and so may edit) the teacher's private details: document, birth date,
   * address, phone and personal email. Without it the server omits them, and the form neither shows
   * nor sends them, so saving can't blank what the caller never saw (PPL-001 BR .1).
   */
  public canEditPrivate = computed(
    () => !this.isEditMode() || this.teacherResource.value()?.sections?.private === 'full',
  );

  constructor() {
    afterRenderEffect(() => {
      const teacher = this.teacherResource.value();
      if (teacher) {
        this.#teacherModel.set({
          firstName: teacher.firstName ?? '',
          middleName: teacher.middleName ?? '',
          fatherName: teacher.fatherName ?? '',
          motherName: teacher.motherName ?? '',
          documentId: teacher.private?.documentId ?? '',
          email: teacher.user?.email ?? '',
          birthDate: teacher.private?.birthDate ? new Date(teacher.private.birthDate).toISOString().split('T')[0] : '',
          gender: teacher.gender ?? '',
          address: teacher.private?.address ?? '',
          phoneNumber: teacher.private?.phoneNumber ?? '',
          personalEmail: teacher.private?.personalEmail ?? '',
          shareBirthday: teacher.private?.shareBirthday ?? false,
          about: teacher.about ?? '',
          officeHours: teacher.officeHours ?? '',
          acceptsParentMessages: teacher.acceptsParentMessages ?? true,
          teacherSince: teacher.teacherSince?.toString() ?? '',
          memberSince: teacher.memberSince ? new Date(teacher.memberSince).toISOString().split('T')[0] : '',
        });
      }
    });
  }

  onSubmit(event: Event) {
    event.preventDefault();

    // Mark all required fields as touched for validation display
    this.teacherForm.firstName().markAsTouched();
    this.teacherForm.fatherName().markAsTouched();
    this.teacherForm.documentId().markAsTouched();
    this.teacherForm.email().markAsTouched();
    this.teacherForm.birthDate().markAsTouched();
    this.teacherForm.gender().markAsTouched();

    submit(this.teacherForm, async () => {
      this.isSaving.set(true);
      const formValue = this.teacherForm().value();

      // Private fields only travel when the caller could read them.
      // The birthday switch is the teacher's own choice: it travels only from their self form.
      const { documentId, birthDate, address, phoneNumber, personalEmail, shareBirthday, ...shared } = formValue;
      const privateFields = this.canEditPrivate()
        ? { documentId, birthDate: birthDate ? new Date(birthDate) : null, address, phoneNumber, personalEmail }
        : {};

      // Convert dates and numbers to proper format
      const request = {
        ...shared,
        ...privateFields,
        teacherSince: formValue.teacherSince ? parseInt(formValue.teacherSince, 10) : null,
        memberSince: formValue.memberSince ? new Date(formValue.memberSince) : null,
      };

      if (this.isSelfMode()) {
        // The teacher editing themself sends only their own fields (the server refuses or drops the rest):
        // the private ones to their dedicated route, the rest to the profile.
        const own = { ...request, shareBirthday } as Record<string, unknown>;
        const isPrivate = (f: string) => (TEACHER_SELF_PRIVATE_FIELDS as readonly string[]).includes(f);
        await firstValueFrom(
          this.http.put(`/api/v1/teachers/${this.id()!}/private`, {
            ...Object.fromEntries(TEACHER_SELF_FIELDS.filter(isPrivate).map((f) => [f, own[f]])),
          }),
        );
        await firstValueFrom(
          this.http.patch('/api/v1/teachers', {
            id: this.id()!,
            ...Object.fromEntries(TEACHER_SELF_FIELDS.filter((f) => !isPrivate(f)).map((f) => [f, own[f]])),
          }),
        );
        this.isSaving.set(false);
        this.toasts.showSuccess('Perfil actualizado');
        this.router.navigate(['/teachers', this.id()!]);
        return;
      }

      if (this.isEditMode()) {
        await firstValueFrom(
          this.http.patch('/api/v1/teachers', {
            ...request,
            id: this.id()!,
          }),
        );
        this.isSaving.set(false);
        this.toasts.showSuccess('Docente actualizado exitosamente');
        this.router.navigate(['/teachers', this.id()!]);
      } else {
        const created = await firstValueFrom(
          this.http.post<{ id: string }>('/api/v1/teachers', {
            // Office hours and the parent-messages switch belong to the teacher's profile, not creation.
            ...Object.fromEntries(Object.entries(request).filter(([k]) => k !== 'officeHours' && k !== 'acceptsParentMessages')),
            organizationId: this.store.currentOrganizationId()!,
          }),
        );
        this.isSaving.set(false);
        this.toasts.showSuccess('Docente creado exitosamente');
        const id = created?.id;
        if (id) {
          this.router.navigate(['/teachers', id]);
        }
      }
    });
  }
}
