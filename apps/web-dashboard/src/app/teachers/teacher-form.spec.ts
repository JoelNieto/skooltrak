import { Confirmation, Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import Store from '../core/store';
import TeacherForm from './teacher-form';

/**
 * PPL-003-S03: the six-section form. It reads the profile (`private`, `education`), saves only what changed to the
 * endpoint each part belongs to (PATCH, PUT education, PUT private) and keeps the teacher's own mode working.
 */
const sections = (over: object) => ({ photo: 'view', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: 'full', ...over });
const teacher = (over: object) => ({
  id: 'T1',
  name: 'Tomás Rojas',
  initials: 'TR',
  title: 'Dr.',
  firstName: 'Tomás',
  middleName: '',
  fatherName: 'Rojas',
  motherName: null,
  gender: 'MALE',
  bio: 'Hola',
  employeeCode: 'EMP-0417',
  education: [{ id: 'E1', degree: 'Licenciatura en Matemáticas', institution: 'UP', year: 2015 }],
  subjects: [{ id: 'S1', name: 'Matemáticas' }],
  officeHours: null,
  acceptsParentMessages: true,
  teacherSince: 2010,
  hiredAt: '2020-03-02T12:00:00.000Z',
  user: { email: 'tomas@school.test', color: null, roleId: 'r-teacher' },
  private: {
    documentId: '8-111-2222',
    birthDate: '1980-05-20T12:00:00.000Z',
    address: 'Av. 1',
    phoneNumber: '555-0001',
    personalEmail: 'tomas@personal.test',
    shareBirthday: false,
  },
  ...over,
});
const ROLES = [
  { id: 'r-teacher', name: 'Docente', description: 'Rol base', custom: false, extraPermissions: [], assignable: true },
  { id: 'r-coord', name: 'Coordinación', description: 'Coordina el ciclo', custom: true, extraPermissions: ['MANAGE_GRADES', 'VIEW_STAFF_PRIVATE'], assignable: true },
];

const settle = async (fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) => {
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
};

function setup() {
  TestBed.resetTestingModule();
  const confirm = vi.fn(() => of(false));
  const toast = { showError: vi.fn(), showSuccess: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: Store, useValue: { currentOrganizationId: () => 'org-1' } },
      { provide: Toast, useValue: toast },
      { provide: Confirmation, useValue: { confirm } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  return { http: TestBed.inject(HttpTestingController), confirm, toast, navigate };
}

async function open(payload: object, roles: object[] = ROLES) {
  const env = setup();
  const fixture = TestBed.createComponent(TeacherForm);
  fixture.componentRef.setInput('id', 'T1');
  fixture.detectChanges();
  env.http.expectOne('/api/v1/teachers/T1').flush(payload);
  // The roles request exists once the profile says the caller may change the role; answer it before waiting for stability.
  for (let round = 0; round < 3; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    for (const request of env.http.match('/api/v1/teachers/roles')) request.flush(roles);
    // The photo editor (the caller may change the photo) asks for the current one.
    for (const request of env.http.match((r) => r.url.endsWith('/photo'))) request.flush({ url: '' });
  }
  await settle(fixture);
  return { ...env, fixture, form: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
}

async function openNew() {
  const env = setup();
  const fixture = TestBed.createComponent(TeacherForm);
  fixture.detectChanges();
  env.http.expectOne('/api/v1/teachers/roles').flush(ROLES);
  await settle(fixture);
  return { ...env, fixture, form: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
}

const save = async (form: TeacherForm) => {
  await form.onSubmit(new Event('submit'));
  await new Promise((resolve) => setTimeout(resolve));
};
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const type = (el: HTMLElement, selector: string, value: string) => {
  const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const body = (request: { request: { body: unknown } }) => request.request.body as Record<string, unknown>;
const flush = async (request: { flush(value: unknown): void }, value: unknown = {}) => {
  request.flush(value);
  await new Promise((resolve) => setTimeout(resolve));
};

describe('TeacherForm — sections', () => {
  it('shows the six numbered sections in the menu with their states', async () => {
    const { el } = await open({ ...teacher({}), sections: sections({ photo: 'edit' }) });
    const menu = Array.from(el.querySelectorAll('nav[aria-label="Secciones del formulario"] a')).map((a) => text(a));
    expect(menu).toEqual([
      '1 Foto Opcional',
      '2 Identidad Completo',
      '3 Perfil público Opcional',
      '4 Comunicación Opcional',
      '5 Asignación y acceso Completo',
      '6 Datos privados Completo',
    ]);
  });

  it('marks Identidad Falta when a required name is cleared, and Datos privados Restringido without private access', async () => {
    const { form, fixture, el } = await open({ ...teacher({ private: undefined }), sections: sections({ private: 'none', birthday: 'none' }) });
    expect(text(el.querySelector('[data-testid="state-private"]'))).toBe('Restringido');
    expect(el.querySelector('[data-testid="private-restricted"]')).not.toBeNull();
    form.teacherForm.firstName().value.set('');
    await settle(fixture);
    expect(text(el.querySelector('[data-testid="state-identity"]'))).toBe('Falta');
  });

  it('fills every field of the six sections from the profile and its nested private record', async () => {
    const { form } = await open({ ...teacher({}), sections: sections({}) });
    expect(form.teacherForm().value()).toMatchObject({
      title: 'Dr.',
      firstName: 'Tomás',
      bio: 'Hola',
      teacherSince: '2010',
      employeeCode: 'EMP-0417',
      hiredAt: '2020-03-02',
      roleId: 'r-teacher',
      documentId: '8-111-2222',
      birthDate: '1980-05-20',
      address: 'Av. 1',
      phoneNumber: '555-0001',
      personalEmail: 'tomas@personal.test',
      shareBirthday: false,
    });
  });

  it('shows the bottom bar with Cancelar and Guardar cambios, and the private-data note to an admin', async () => {
    const { el } = await open({ ...teacher({}), sections: sections({}) });
    const bar = text(el.querySelector('[data-testid="form-bar"]'));
    expect(bar).toContain('Cancelar');
    expect(bar).toContain('Guardar cambios');
    expect(bar).toContain('Los cambios en datos privados quedan registrados.');
  });
});

describe('TeacherForm — unsaved changes', () => {
  it('shows no count at first, then counts each changed field and education row', async () => {
    const { form, fixture, el } = await open({ ...teacher({}), sections: sections({}) });
    expect(el.querySelector('[data-testid="unsaved-count"]')).toBeNull();
    form.teacherForm.bio().value.set('Nueva bio');
    await settle(fixture);
    expect(text(el.querySelector('[data-testid="unsaved-count"]'))).toBe('1 cambio sin guardar');
    form.teacherForm.title().value.set('Dra.');
    (el.querySelector('button[type="button"][aria-label="Quitar título 1"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(text(el.querySelector('[data-testid="unsaved-count"]'))).toBe('3 cambios sin guardar');
  });

  it('asks before leaving with changes, and leaves freely without', async () => {
    const { form, fixture, confirm } = await open({ ...teacher({}), sections: sections({}) });
    expect(form.canLeave()).toBe(true);
    form.teacherForm.bio().value.set('Otra');
    await settle(fixture);
    const answer = form.canLeave();
    expect(answer).not.toBe(true);
    expect(await firstValueFrom(answer as never)).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cambios sin guardar', message: expect.stringContaining('1 cambio sin guardar') }));
  });
});

describe('TeacherForm — bio counter and limits (BR .1)', () => {
  it('turns the counter danger and disables saving at 281, and sends nothing', async () => {
    const { form, fixture, el, http } = await open({ ...teacher({}), sections: sections({}) });
    form.teacherForm.bio().value.set('x'.repeat(280));
    await settle(fixture);
    const counter = el.querySelector('[data-testid="bio-counter"]')!;
    expect(text(counter)).toBe('280 / 280');
    expect(counter.getAttribute('data-tone')).toBe('muted');
    expect((el.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(false);

    form.teacherForm.bio().value.set('x'.repeat(281));
    await settle(fixture);
    expect(text(counter)).toBe('281 / 280');
    expect(counter.getAttribute('data-tone')).toBe('danger');
    expect(counter.className).toContain('text-error');
    expect((el.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    expect(text(el.querySelector('[data-testid="state-profile"]'))).toBe('Falta');
    await save(form);
    http.expectNone('/api/v1/teachers');
  });

  it('disables saving for office hours over 120 characters', async () => {
    const { form, fixture, el } = await open({ ...teacher({}), sections: sections({}) });
    form.teacherForm.officeHours().value.set('y'.repeat(121));
    await settle(fixture);
    expect((el.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    expect(text(el)).toContain('El horario admite hasta 120 caracteres.');
  });
});

describe('TeacherForm — education list', () => {
  it('adds and removes rows with visible labels, and blocks a row without a degree', async () => {
    const { form, fixture, el, http } = await open({ ...teacher({}), sections: sections({}) });
    expect(el.querySelectorAll('[data-testid="education-row"]')).toHaveLength(1);
    expect(text(el.querySelector('[data-testid="education-row"]'))).toContain('Título');
    expect(text(el.querySelector('[data-testid="education-row"]'))).toContain('Institución');
    expect(text(el.querySelector('[data-testid="education-row"]'))).toContain('Año');
    (Array.from(el.querySelectorAll('button')).find((b) => text(b) === 'Agregar título') as HTMLButtonElement).click();
    await settle(fixture);
    expect(el.querySelectorAll('[data-testid="education-row"]')).toHaveLength(2);
    type(el, '#education-year-1', '2019');
    await settle(fixture);
    expect((el.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    expect(text(el.querySelector('[data-testid="education"]'))).toContain('Escribe el título');
    await save(form);
    http.expectNone('/api/v1/teachers/T1/education');
  });

  it('saves the list with PUT /teachers/:id/education, and nothing else when only it changed', async () => {
    const { form, fixture, el, http, navigate } = await open({ ...teacher({}), sections: sections({}) });
    (Array.from(el.querySelectorAll('button')).find((b) => text(b) === 'Agregar título') as HTMLButtonElement).click();
    await settle(fixture);
    type(el, '#education-degree-1', 'Maestría en Educación');
    type(el, '#education-year-1', '2019');
    await settle(fixture);
    const saving = save(form);
    const put = http.expectOne('/api/v1/teachers/T1/education');
    expect(put.request.method).toBe('PUT');
    expect(body(put)).toEqual({
      education: [
        { degree: 'Licenciatura en Matemáticas', institution: 'UP', year: 2015 },
        { degree: 'Maestría en Educación', institution: '', year: 2019 },
      ],
    });
    await flush(put, []);
    await saving;
    http.expectNone('/api/v1/teachers');
    http.expectNone('/api/v1/teachers/T1/private');
    expect(navigate).toHaveBeenCalledWith(['/teachers', 'T1']);
  });
});

describe('TeacherForm — admin save', () => {
  it('sends only the changed fields to PATCH and none of the private ones', async () => {
    const { form, http } = await open({ ...teacher({}), sections: sections({}) });
    form.teacherForm.bio().value.set('Nueva');
    form.teacherForm.title().value.set('');
    form.teacherForm.employeeCode().value.set('EMP-9');
    const saving = save(form);
    const patch = http.expectOne('/api/v1/teachers');
    expect(patch.request.method).toBe('PATCH');
    expect(body(patch)).toEqual({ id: 'T1', title: null, bio: 'Nueva', employeeCode: 'EMP-9' });
    await flush(patch);
    await saving;
    http.expectNone('/api/v1/teachers/T1/private');
    http.expectNone('/api/v1/teachers/T1/education');
  });

  it('sends nothing when nothing changed', async () => {
    const { form, http, navigate } = await open({ ...teacher({}), sections: sections({}) });
    await save(form);
    http.expectNone('/api/v1/teachers');
    expect(navigate).toHaveBeenCalled();
  });

  it('saves Datos privados through PUT /teachers/:id/private, only the changed ones and never the birthday switch', async () => {
    const { form, http } = await open({ ...teacher({}), sections: sections({}) });
    expect(form.teacherForm.documentId().value()).toBe('8-111-2222');
    form.teacherForm.phoneNumber().value.set('555-9999');
    form.teacherForm.shareBirthday().value.set(true); // even if the model changed, the admin form never sends it
    const saving = save(form);
    const put = http.expectOne('/api/v1/teachers/T1/private');
    expect(put.request.method).toBe('PUT');
    expect(body(put)).toEqual({ phoneNumber: '555-9999' });
    await flush(put);
    await saving;
    http.expectNone('/api/v1/teachers');
  });

  it('shows no private fields, and calls no private endpoint, when the caller cannot read them', async () => {
    const { form, http, el } = await open({ ...teacher({ private: undefined }), sections: sections({ private: 'none', birthday: 'none' }) });
    expect(el.querySelector('#documentId')).toBeNull();
    expect(el.querySelector('#shareBirthday')).toBeNull();
    form.teacherForm.bio().value.set('Nueva');
    form.teacherForm.phoneNumber().value.set('hack');
    const saving = save(form);
    const patch = http.expectOne('/api/v1/teachers');
    expect(body(patch)).toEqual({ id: 'T1', bio: 'Nueva' });
    await flush(patch);
    await saving;
    http.expectNone('/api/v1/teachers/T1/private');
  });

  it('shows the birthday switch read-only to the admin', async () => {
    const { el } = await open({ ...teacher({}), sections: sections({}) });
    expect(el.querySelector('#shareBirthday')).toBeNull();
    expect(text(el.querySelector('#shareBirthdayReadOnly'))).toContain('Cumpleaños visible para colegas: No');
  });

  it('shows "Ese código ya está en uso." on the employee code field when the API answers 409', async () => {
    const { form, http, el, fixture, toast } = await open({ ...teacher({}), sections: sections({}) });
    form.teacherForm.employeeCode().value.set('EMP-0001');
    const saving = save(form);
    http.expectOne('/api/v1/teachers').flush({ message: 'Ese código ya está en uso.', code: 'EMPLOYEE_CODE_IN_USE' }, { status: 409, statusText: 'Conflict' });
    await saving;
    await settle(fixture);
    expect(text(el.querySelector('#employeeCode')?.closest('ui-field'))).toContain('Ese código ya está en uso.');
    expect(text(el.querySelector('[data-testid="state-access"]'))).toBe('Falta');
    expect(toast.showError).not.toHaveBeenCalled();
    // Changing the value clears the refusal.
    form.teacherForm.employeeCode().value.set('EMP-0002');
    await settle(fixture);
    expect(text(el.querySelector('#employeeCode')?.closest('ui-field'))).not.toContain('Ese código ya está en uso.');
  });
});

describe('TeacherForm — role (BR .4)', () => {
  it('offers Docente and the school roles, each with what it adds, and describes the chosen one', async () => {
    const { el, fixture, form } = await open({ ...teacher({}), sections: sections({}) });
    const options = Array.from(el.querySelectorAll('#roleId option')).map((o) => text(o));
    expect(options).toEqual(['Docente', 'Coordinación · +2 permisos']);
    const list = text(el.querySelector('[data-testid="role-options"]'));
    expect(list).toContain('Coordinación: Coordina el ciclo Añade a Docente: MANAGE_GRADES, VIEW_STAFF_PRIVATE.');
    form.teacherForm.roleId().value.set('r-coord');
    await settle(fixture);
    expect(text(el.querySelector('#roleId')?.closest('ui-field'))).toContain('Coordina el ciclo');
    expect(text(el)).toContain('Roles y permisos');
  });

  it('sends roleId when it changes, and a role the select does not offer is shown as the current one', async () => {
    const { form, http } = await open({ ...teacher({}), sections: sections({}) });
    form.teacherForm.roleId().value.set('r-coord');
    const saving = save(form);
    const patch = http.expectOne('/api/v1/teachers');
    expect(body(patch)).toEqual({ id: 'T1', roleId: 'r-coord' });
    await flush(patch);
    await saving;

    const other = await open({ ...teacher({ user: { email: 'a@b.test', roleId: 'r-admin' } }), sections: sections({}) });
    expect(text(other.el.querySelector('#roleId option'))).toBe('Rol actual (no seleccionable aquí)');
  });

  it('shows an option the caller cannot assign disabled, with the reason', async () => {
    const { el } = await open({ ...teacher({}), sections: sections({}) }, [
      ROLES[0],
      { ...ROLES[1], assignable: false, reason: 'Tiene permisos que tú no tienes.' },
    ]);
    const options = Array.from(el.querySelectorAll('#roleId option')) as HTMLOptionElement[];
    expect(options.map((o) => o.disabled)).toEqual([false, true]);
    expect(text(options[1])).toContain('Tiene permisos que tú no tienes.');
  });

  it('on one\'s own record shows the role read-only with the reason, and never sends it', async () => {
    const { el, form, http } = await open({ ...teacher({}), viewer: 'self', sections: sections({}) });
    expect(el.querySelector('#roleId')).toBeNull();
    expect(text(el.querySelector('[data-testid="own-role"]'))).toContain('No puedes cambiar tu propio rol.');
    expect(text(el.querySelector('[data-testid="own-role"]'))).toContain('Docente');
    form.teacherForm.bio().value.set('Nueva bio');
    const saving = save(form);
    const patch = http.expectOne('/api/v1/teachers');
    expect(body(patch)).toEqual({ id: 'T1', bio: 'Nueva bio' });
    await flush(patch);
    await saving;
  });

  it('does not send roleId when it is unchanged', async () => {
    const { form, http } = await open({ ...teacher({}), sections: sections({}) });
    form.teacherForm.bio().value.set('Otra');
    const saving = save(form);
    const patch = http.expectOne('/api/v1/teachers');
    expect(body(patch)).not.toHaveProperty('roleId');
    await flush(patch);
    await saving;
  });

  it('shows no role select to a caller who may not change it', async () => {
    const { el } = await open({ ...teacher({}), sections: sections({ edit: 'self' }) });
    expect(el.querySelector('#roleId')).toBeNull();
  });
});

describe('TeacherForm — the teacher editing themself', () => {
  const self = () => ({ ...teacher({ user: { email: 'tomas@school.test', color: null } }), sections: sections({ edit: 'self', photo: 'edit' }) });

  it('hides Asignación y acceso and renumbers the sections 1 to 5', async () => {
    const { el } = await open(self());
    expect(el.querySelector('#section-access')).toBeNull();
    expect(Array.from(el.querySelectorAll('nav[aria-label="Secciones del formulario"] a')).map((a) => text(a).split(' ')[0])).toEqual(['1', '2', '3', '4', '5']);
    expect(text(el.querySelector('[data-testid="menu-private"]'))).toContain('Datos privados');
    expect(text(el.querySelector('#section-private-title'))).toBe('5 · Datos privados');
  });

  it('locks the names, gender, cédula and birth date with "Pide el cambio a RR. HH.", and leaves the own fields editable', async () => {
    const { el } = await open(self());
    for (const id of ['firstName', 'middleName', 'fatherName', 'motherName', 'gender', 'documentId', 'birthDate']) {
      expect((el.querySelector(`#${id}`) as HTMLInputElement).disabled).toBe(true);
    }
    for (const id of ['title', 'bio', 'teacherSince', 'officeHours', 'acceptsParentMessages', 'phoneNumber', 'personalEmail', 'address', 'shareBirthday']) {
      expect((el.querySelector(`#${id}`) as HTMLInputElement).disabled).toBe(false);
    }
    expect(el.querySelectorAll('.ui-field-hint').length).toBeGreaterThan(0);
    expect(text(el.querySelector('#firstName')?.closest('ui-field'))).toContain('Pide el cambio a RR. HH.');
    expect(text(el.querySelector('#documentId')?.closest('ui-field'))).toContain('Pide el cambio a RR. HH.');
    expect(text(el)).toContain('Mostrar mi cumpleaños a mis colegas');
  });

  it('saves the four private fields to PUT /teachers/:id/private and the rest to PATCH, nothing locked', async () => {
    const { form, http } = await open(self());
    form.teacherForm.shareBirthday().value.set(true);
    form.teacherForm.bio().value.set('Nueva');
    form.teacherForm.title().value.set('Mgtr.');
    form.teacherForm.address().value.set('Calle 2');
    const saving = save(form);
    const patch = http.expectOne('/api/v1/teachers');
    expect(body(patch)).toEqual({ id: 'T1', title: 'Mgtr.', bio: 'Nueva' });
    await flush(patch);
    const put = http.expectOne('/api/v1/teachers/T1/private');
    expect(put.request.method).toBe('PUT');
    expect(body(put)).toEqual({ address: 'Calle 2', shareBirthday: true });
    await flush(put);
    await saving;
  });
});

describe('TeacherForm — own form at /profile/teacher (PPL-003-S04)', () => {
  const me = (over: object = {}) => ({
    ...teacher({ user: { email: 'tomas@school.test', color: null } }),
    viewer: 'self',
    sections: sections({ edit: 'self', photo: 'edit' }),
    ...over,
  });

  async function openOwn(payload: object | null, error?: { status: number }) {
    const env = setup();
    const fixture = TestBed.createComponent(TeacherForm);
    fixture.componentRef.setInput('own', true);
    fixture.detectChanges();
    const request = env.http.expectOne('/api/v1/teachers/me');
    if (payload) request.flush(payload);
    else request.flush(null, { status: error?.status ?? 404, statusText: 'Not Found' });
    for (let round = 0; round < 3; round++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      for (const photo of env.http.match((r) => r.url.endsWith('/photo'))) photo.flush({ url: '' });
    }
    await settle(fixture);
    return { ...env, fixture, form: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('loads GET /teachers/me and is the self form: five sections, the birthday switch, no access section', async () => {
    const { el } = await openOwn(me());
    expect(text(el.querySelector('h1'))).toBe('Editar mi perfil');
    expect(el.querySelector('#section-access')).toBeNull();
    expect(text(el.querySelector('#section-private-title'))).toBe('5 · Datos privados');
    expect(text(el)).toContain('Mostrar mi cumpleaños a mis colegas');
    expect(text(el.querySelector('[data-testid="subjects"]'))).toContain('Las materias las asigna Administración.');
  });

  it('is the self form for an admin who is the teacher too: the server says edit self', async () => {
    const { el } = await openOwn(me({ viewer: 'self', sections: sections({ edit: 'self', private: 'full' }) }));
    expect(el.querySelector('#shareBirthday')).not.toBeNull();
    expect(el.querySelector('#roleId')).toBeNull();
    expect(el.querySelector('#section-access')).toBeNull();
  });

  it('notes that RR. HH. changes the grey fields, locks them, and links to Ver como familia', async () => {
    const { el } = await openOwn(me());
    expect(text(el.querySelector('[data-testid="self-note"]'))).toBe('Los campos en gris los cambia RR. HH.');
    expect(el.querySelector('[data-testid="private-note"]')).toBeNull();
    expect((el.querySelector('#firstName') as HTMLInputElement).disabled).toBe(true);
    expect(text(el.querySelector('#documentId')?.closest('ui-field'))).toContain('Pide el cambio a RR. HH.');
    const link = el.querySelector<HTMLAnchorElement>('[data-testid="preview-link"]')!;
    expect(text(link)).toBe('Ver como familia');
    expect(link.getAttribute('href')).toBe('/profile/teacher/preview');
  });

  it('shows the breadcrumb Mi perfil and cancels to the profile page', async () => {
    const { el } = await openOwn(me());
    expect(text(el.querySelector('ui-breadcrumbs'))).toContain('Mi perfil');
    const cancel = Array.from(el.querySelectorAll<HTMLAnchorElement>('[data-testid="form-bar"] a')).find((a) => text(a) === 'Cancelar');
    expect(cancel?.getAttribute('href')).toBe('/teachers/T1');
  });

  it('saves the public fields with PATCH /teachers/me (only the whitelist), never PATCH /teachers', async () => {
    const { form, http, toast, navigate } = await openOwn(me());
    form.teacherForm.bio().value.set('Nueva');
    form.teacherForm.officeHours().value.set('Lunes 3pm');
    form.teacherForm.acceptsParentMessages().value.set(false);
    const saving = save(form);
    const patch = http.expectOne('/api/v1/teachers/me');
    expect(patch.request.method).toBe('PATCH');
    expect(body(patch)).toEqual({ bio: 'Nueva', officeHours: 'Lunes 3pm', acceptsParentMessages: false });
    await flush(patch);
    await saving;
    http.expectNone('/api/v1/teachers');
    expect(toast.showSuccess).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/teachers', 'T1']);
  });

  it('saves private fields with the switch to PUT /teachers/:id/private, using the id of the loaded profile', async () => {
    const { form, http } = await openOwn(me());
    form.teacherForm.shareBirthday().value.set(true);
    form.teacherForm.phoneNumber().value.set('555-9');
    const saving = save(form);
    http.expectNone('/api/v1/teachers/me');
    const put = http.expectOne('/api/v1/teachers/T1/private');
    expect(put.request.method).toBe('PUT');
    expect(body(put)).toEqual({ phoneNumber: '555-9', shareBirthday: true });
    await flush(put);
    await saving;
  });

  it('saves education with PUT /teachers/:id/education', async () => {
    const { form, http } = await openOwn(me());
    form.teacherForm.bio().value.set('x');
    (form as unknown as { addRow(): void }).addRow();
    await new Promise((resolve) => setTimeout(resolve));
    (form as unknown as { setEducation(key: number, field: string, value: string): void }).setEducation(
      (form as unknown as { education(): { key: number }[] }).education().at(-1)!.key,
      'degree',
      'Doctorado',
    );
    const saving = save(form);
    await flush(http.expectOne('/api/v1/teachers/me'));
    const put = http.expectOne('/api/v1/teachers/T1/education');
    expect(put.request.method).toBe('PUT');
    expect((body(put)['education'] as { degree: string }[]).map((r) => r.degree)).toEqual(['Licenciatura en Matemáticas', 'Doctorado']);
    await flush(put, []);
    await saving;
  });

  it('keeps the unsaved count and the leave confirmation', async () => {
    const { form, el, fixture, confirm } = await openOwn(me());
    expect(el.querySelector('[data-testid="unsaved-count"]')).toBeNull();
    form.teacherForm.bio().value.set('Cambiada');
    fixture.detectChanges();
    expect(text(el.querySelector('[data-testid="unsaved-count"]'))).toBe('1 cambio sin guardar');
    form.canLeave();
    expect(confirm).toHaveBeenCalled();
  });

  it('sends nothing when nothing changed', async () => {
    const { form, http } = await openOwn(me());
    await save(form);
    http.expectNone('/api/v1/teachers/me');
    http.expectNone('/api/v1/teachers/T1/private');
  });

  it('says so, and shows no form, when the caller has no teacher profile (404)', async () => {
    const { el } = await openOwn(null);
    expect(text(el.querySelector('[data-testid="no-teacher"]'))).toBe('No tienes un perfil docente.');
    expect(el.querySelector('form')).toBeNull();
  });
});

describe('TeacherForm — new teacher', () => {
  it('starts on the seeded role and shows no unsaved changes', async () => {
    const { form, el } = await openNew();
    expect(form.teacherForm.roleId().value()).toBe('r-teacher');
    expect(el.querySelector('[data-testid="unsaved-count"]')).toBeNull();
    expect(text(el.querySelector('h1'))).toBe('Nuevo docente');
    expect(text(el.querySelector('[data-testid="photo-pending"]'))).toContain('Podrás subir la foto');
    expect(text(el.querySelector('button[type="submit"]'))).toBe('Crear docente');
  });

  it('refuses to create without the required fields', async () => {
    const { form, http } = await openNew();
    await save(form);
    http.expectNone('/api/v1/teachers');
    expect(form.missing()).toEqual(['firstName', 'fatherName', 'gender', 'email', 'documentId', 'birthDate']);
  });

  it('creates with the private details flat, then sends office hours and the education with the new id', async () => {
    const { form, http, navigate, fixture, el } = await openNew();
    const set = (field: string, value: string) =>
      (form.teacherForm as unknown as Record<string, () => { value: { set(v: string): void } }>)[field]().value.set(value);
    set('firstName', 'Ana');
    set('fatherName', 'Pérez');
    set('gender', 'FEMALE');
    set('email', 'ana@school.test');
    set('documentId', '8-1-1');
    set('birthDate', '1990-01-02');
    set('employeeCode', 'EMP-5');
    set('officeHours', 'Lunes 3pm');
    (Array.from(el.querySelectorAll('button')).find((b) => text(b) === 'Agregar título') as HTMLButtonElement).click();
    await settle(fixture);
    type(el, '#education-degree-0', 'Licenciatura');
    await settle(fixture);
    const saving = save(form);
    const post = http.expectOne('/api/v1/teachers');
    expect(post.request.method).toBe('POST');
    expect(body(post)).toMatchObject({ firstName: 'Ana', email: 'ana@school.test', documentId: '8-1-1', employeeCode: 'EMP-5', organizationId: 'org-1', roleId: 'r-teacher' });
    expect(body(post)).not.toHaveProperty('officeHours');
    expect(body(post)).not.toHaveProperty('shareBirthday');
    await flush(post, { id: 'T9' });
    const patch = http.expectOne('/api/v1/teachers');
    expect(body(patch)).toEqual({ id: 'T9', officeHours: 'Lunes 3pm', acceptsParentMessages: true });
    await flush(patch);
    const put = http.expectOne('/api/v1/teachers/T9/education');
    expect(body(put)).toEqual({ education: [{ degree: 'Licenciatura', institution: '', year: null }] });
    await flush(put, []);
    await saving;
    expect(navigate).toHaveBeenCalledWith(['/teachers', 'T9']);
  });
});
