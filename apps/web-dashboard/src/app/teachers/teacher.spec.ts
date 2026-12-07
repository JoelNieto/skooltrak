import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DeferBlockBehavior, DeferBlockState } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Teacher from './teacher';

/** PPL-003-S01: the profile renders the nested private record, or a colleague's shared birthday. */
const base = {
  id: 'T1',
  name: 'Tomás Rojas',
  fullName: 'Tomás Rojas',
  initials: 'TR',
  gender: 'MALE',
  user: { email: 'tomas@school.test', emailVerified: true, color: null },
  subjects: [],
  courses: [],
  classGroups: [],
};
const full = { photo: 'view', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: 'none' };
const colleague = { ...full, private: 'none', birthday: 'dayMonth' };

async function render(payload: object) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(Teacher);
  fixture.componentRef.setInput('id', 'T1');
  fixture.detectChanges();
  http.expectOne('/api/v1/teachers/T1').flush(payload);
  fixture.detectChanges();
  for (const block of await fixture.getDeferBlocks()) await block.render(DeferBlockState.Complete);
  fixture.detectChanges();
  for (const photo of http.match('/api/v1/teachers/T1/photo')) photo.flush({ url: '' });
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

async function open(payload: object) {
  return ((await render(payload)).textContent ?? '').replace(/\s+/g, ' ');
}

describe('Teacher profile — personal details', () => {
  it('shows the private record to a caller who reads it', async () => {
    const text = await open({
      ...base,
      private: { documentId: '8-111-2222', birthDate: '1980-05-20T12:00:00.000Z', address: 'Av. 1', phoneNumber: '555-0001', personalEmail: 't@p.test', shareBirthday: false },
      sections: full,
    });
    for (const shown of ['8-111-2222', '20/05/1980', 'Av. 1', '555-0001', 't@p.test']) expect(text).toContain(shown);
    expect(text).not.toContain('Cumpleaños');
  });

  it('shows a colleague only "Cumpleaños" as day and month when it is shared', async () => {
    const text = await open({ ...base, birthday: { day: 14, month: 3 }, sections: colleague });
    expect(text).toContain('Cumpleaños');
    expect(text).toContain('14 de marzo');
    expect(text).not.toContain('Documento de identidad');
    expect(text).not.toContain('Teléfono');
  });

  it('shows a colleague no birthday when the teacher does not share it', async () => {
    const text = await open({ ...base, sections: { ...colleague, birthday: 'none' } });
    expect(text).not.toContain('Cumpleaños');
    expect(text).not.toContain('Fecha de nacimiento');
  });
});

/** PPL-003-S02: the new layout renders what the server sent. */
const rows = [
  { courseId: 'K1', subject: 'Matemáticas', groupId: 'G1', groupName: '7° A', studentCount: 24, days: ['MONDAY', 'WEDNESDAY', 'FRIDAY'], childNames: [] },
];
const staff = {
  ...base,
  fullName: 'Tomás  Rojas',
  teacherSince: 2010,
  memberSince: '2021-02-07T12:00:00.000Z',
  officeHours: 'martes y jueves, 2:00–3:00 pm',
  acceptsParentMessages: true,
  subjects: [
    { id: 'S1', name: 'Matemáticas' },
    { id: 'S2', name: 'Física' },
  ],
  classGroups: [{ id: 'G1', name: '7° A', studentCount: 24 }],
  courseRows: rows,
  actions: [],
  viewer: 'colleague',
  sections: full,
};
const family = {
  ...base,
  gender: 'FEMALE',
  user: { color: null },
  acceptsParentMessages: false,
  classGroups: [],
  courseRows: [{ ...rows[0], studentCount: null, days: ['MONDAY', 'WEDNESDAY'], childNames: ['Valeria'] }],
  actions: [],
  viewer: 'family',
  sections: { photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none' },
};

describe('Teacher profile — layout', () => {
  it('renders the header: name, subline and a chip per subject, homeroom group and open messages', async () => {
    const el = await render(staff);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Tomás Rojas');
    expect(el.querySelector('[data-testid="teacher-subline"]')?.textContent?.trim()).toBe('Docente de Matemáticas y Física · Enseña desde 2010');
    const chips = el.querySelector('[data-testid="teacher-chips"]')?.textContent?.replace(/\s+/g, ' ') ?? '';
    for (const chip of ['Matemáticas', 'Física', 'Consejero de 7° A', 'Recibe mensajes de familias']) expect(chips).toContain(chip);
  });

  it('shows the actions the server sent, the first as primary, and none when it sent none', async () => {
    const el = await render({ ...staff, actions: [{ id: 'edit', label: 'Editar perfil', link: '/teachers/T1/edit' }] });
    const links = Array.from(el.querySelectorAll('[data-testid="teacher-actions"] a'));
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Editar perfil']);
    expect(links[0].getAttribute('href')).toBe('/teachers/T1/edit');
    expect((await render(staff)).querySelector('[data-testid="teacher-actions"]')).toBeNull();
  });

  it('shows the office hours strip only when set', async () => {
    expect(await open(staff)).toContain('Horario de atención: martes y jueves, 2:00–3:00 pm');
    expect((await render({ ...staff, officeHours: null })).querySelector('[data-testid="office-hours"]')).toBeNull();
  });

  it('lists courses with counts and days, and the homeroom group', async () => {
    const el = await render(staff);
    expect(el.querySelector('[data-testid="course-title"]')?.textContent?.trim()).toBe('Matemáticas · 7° A');
    expect(el.querySelector('[data-testid="course-meta"]')?.textContent?.trim()).toBe('24 estudiantes · lun, mié, vie');
    expect(el.querySelector('[data-testid="group-title"]')?.textContent?.trim()).toBe('Consejería · 7° A');
    expect(el.querySelector('#courses-title')?.textContent?.trim()).toBe('Cursos y grupos');
  });

  it('shows the work email, the hire date and no role to a colleague', async () => {
    const text = await open(staff);
    expect(text).toContain('Correo institucional');
    expect(text).toContain('Desde 7 feb 2021');
    expect(text).not.toContain('Rol y permisos');
  });

  it('shows the role to the admin: the name and what it adds over Docente', async () => {
    const plain = await render({ ...staff, viewer: 'admin', roleSummary: { name: 'Docente', custom: false, extraPermissions: [] } });
    expect(plain.querySelector('[data-testid="role"]')?.textContent?.replace(/\s+/g, ' ')).toContain('Docente · sin permisos extra');
    const text = await open({ ...staff, viewer: 'admin', roleSummary: { name: 'Coordinadora', custom: true, extraPermissions: ['MANAGE_GRADES'] } });
    expect(text).toContain('Coordinadora');
    expect(text).toContain('MANAGE_GRADES');
  });

  it('shows family "Con tu familia" with the child, the note, the message line and nothing private', async () => {
    const el = await render(family);
    const text = (el.textContent ?? '').replace(/\s+/g, ' ');
    expect(el.querySelector('#courses-title')?.textContent?.trim()).toBe('Con tu familia');
    expect(el.querySelector('[data-testid="course-meta"]')?.textContent?.trim()).toBe('Curso de Valeria · lun, mié');
    expect(text).toContain('Solo ves los cursos que la docente da a tus hijos.');
    expect(text).toContain('Escríbele por Skooltrak. Los datos personales del personal docente no se comparten.');
    expect(el.querySelector('[data-testid="personal-data"]')).toBeNull();
    expect(el.querySelector('[data-testid="work-data"]')).toBeNull();
    expect(text).not.toContain('Recibe mensajes de familias');
    expect(text).toContain('Aún no ha escrito su presentación.');
  });

  it('offers the teacher Agregar when the bio is empty, and the bio when set', async () => {
    const own = { ...staff, viewer: 'self', sections: { ...full, edit: 'self' } };
    expect(await open(own)).toContain('Agregar');
    const text = await open({ ...own, about: 'Doy clases hace años.' });
    expect(text).toContain('Doy clases hace años.');
    expect(text).not.toContain('Agregar');
  });

  it('marks the private details Privado, with the note of the row', async () => {
    const text = await open({
      ...staff,
      viewer: 'self',
      private: { documentId: '8-1-2', birthDate: '1980-05-20T12:00:00.000Z', address: 'Av. 1', phoneNumber: '1', personalEmail: 'a@b.test' },
      sections: { ...full, edit: 'self' },
    });
    expect(text).toContain('Privado');
    expect(text).toContain('Solo tú y RR. HH. ven estos datos.');
  });
});
