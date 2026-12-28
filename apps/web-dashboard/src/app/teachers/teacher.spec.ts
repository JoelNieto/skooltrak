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
  it('writes a birth date held as midnight UTC as that day, west of Greenwich @FR-LOC-001.7', async () => {
    vi.stubEnv('TZ', 'America/Panama');
    const text = await open({
      ...base,
      private: { documentId: '8-1-2', birthDate: '1980-05-20T00:00:00.000Z', shareBirthday: false },
      sections: full,
    });
    expect(text).toContain('20 may 1980');
    vi.unstubAllEnvs();
  });

  it('shows the private record to a caller who reads it', async () => {
    const text = await open({
      ...base,
      private: { documentId: '8-111-2222', birthDate: '1980-05-20T12:00:00.000Z', address: 'Av. 1', phoneNumber: '555-0001', personalEmail: 't@p.test', shareBirthday: false },
      sections: full,
    });
    for (const shown of ['8-111-2222', '20 may 1980', 'Av. 1', '555-0001', 't@p.test']) expect(text).toContain(shown);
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
  hiredAt: '2021-02-07T12:00:00.000Z',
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
    const text = await open({ ...own, bio: 'Doy clases hace años.' });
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

  describe('PPL-003-S03: title, Formación and Código', () => {
    const education = [
      { id: 'E1', degree: 'Licenciatura en Matemáticas', institution: 'Universidad de Panamá', year: 2015 },
      { id: 'E2', degree: 'Maestría en Educación', institution: '', year: null },
    ];

    it('reads "{title} {full name}" in the header, and the plain name without a title', async () => {
      expect((await render({ ...staff, title: 'Dra.' })).querySelector('h1')?.textContent?.trim()).toBe('Dra. Tomás Rojas');
      expect((await render({ ...staff, title: null })).querySelector('h1')?.textContent?.trim()).toBe('Tomás Rojas');
    });

    it('lists Formación under Sobre mí for a guardian: "Licenciatura en Matemáticas, 2015"', async () => {
      const el = await render({ ...family, education });
      const rowsText = Array.from(el.querySelectorAll('[data-testid="about"] [data-testid="education-row"]')).map((r) =>
        Array.from(r.querySelectorAll('span')).map((span) => span.textContent?.trim()).join(' | '),
      );
      expect(el.querySelector('[data-testid="education"] h3')?.textContent?.trim()).toBe('Formación');
      expect(rowsText).toEqual(['Licenciatura en Matemáticas, 2015 | Universidad de Panamá', 'Maestría en Educación']);
      expect(el.textContent).not.toContain('Aún no ha escrito su presentación.');
    });

    it('shows no Formación block without education', async () => {
      expect((await render(staff)).querySelector('[data-testid="education"]')).toBeNull();
    });

    it('shows Código in Datos laborales to staff rows, "—" when there is none', async () => {
      expect((await render({ ...staff, employeeCode: 'EMP-0417' })).querySelector('[data-testid="employee-code"]')?.textContent?.trim()).toBe('EMP-0417');
      expect((await render(staff)).querySelector('[data-testid="employee-code"]')?.textContent?.trim()).toBe('—');
    });

    it('shows no Código to a guardian, even if one were in the payload', async () => {
      const el = await render({ ...family, employeeCode: 'EMP-0417' });
      expect(el.querySelector('[data-testid="employee-code"]')).toBeNull();
      expect(el.textContent).not.toContain('EMP-0417');
    });
  });
});

describe('Teacher profile — Ver como familia (PPL-003-S04 FR .8)', () => {
  const family = { photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none' };
  const previewPayload = {
    ...base,
    viewer: 'family',
    bio: 'Matemáticas',
    officeHours: 'Lunes 3pm',
    acceptsParentMessages: true,
    coursesSample: true,
    courseRows: [],
    actions: [{ id: 'message', label: 'Enviar mensaje', link: '/communication/direct' }],
    user: { color: null },
    sections: family,
  };

  async function preview(payload: object) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Playthrough,
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Teacher);
    fixture.componentRef.setInput('preview', true);
    fixture.detectChanges();
    const request = http.expectOne((r) => r.url === '/api/v1/teachers/me');
    expect(request.request.params.get('as')).toBe('family');
    request.flush(payload);
    fixture.detectChanges();
    for (const block of await fixture.getDeferBlocks()) await block.render(DeferBlockState.Complete);
    fixture.detectChanges();
    for (const photo of http.match('/api/v1/teachers/T1/photo')) photo.flush({ url: '' });
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const norm = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('reads GET /teachers/me?as=family and shows the banner with Volver a mi perfil', async () => {
    const el = await preview(previewPayload);
    expect(norm(el.querySelector('[data-testid="preview-banner"]'))).toContain('Así te ven las familias');
    const back = el.querySelector<HTMLAnchorElement>('[data-testid="preview-back"]')!;
    expect(norm(back)).toBe('Volver a mi perfil');
    expect(back.getAttribute('href')).toBe('/teachers/T1');
  });

  it('shows the sample note instead of courses, and no private data, work email or employee code', async () => {
    const el = await preview(previewPayload);
    expect(norm(el.querySelector('[data-testid="courses"]'))).toContain('Con tu familia');
    expect(norm(el.querySelector('[data-testid="courses-sample"]'))).toBe('Las familias ven solo los cursos que das a sus hijos.');
    expect(el.querySelector('[data-testid="no-courses"]')).toBeNull();
    expect(el.querySelector('[data-testid="personal-data"]')).toBeNull();
    expect(el.querySelector('[data-testid="work-data"]')).toBeNull();
    expect(norm(el.querySelector('[data-testid="contact"]'))).toContain('Escríbele por Skooltrak');
    expect(el.textContent).not.toContain('tomas@school.test');
  });

  it('shows Enviar mensaje only when the server sent it (parent messages on)', async () => {
    const on = await preview(previewPayload);
    expect(norm(on.querySelector('[data-testid="teacher-actions"]'))).toBe('Enviar mensaje');
    const off = await preview({ ...previewPayload, acceptsParentMessages: false, actions: [] });
    expect(off.querySelector('[data-testid="teacher-actions"]')).toBeNull();
  });

  it('offers no photo change or edit link in the preview', async () => {
    const el = await preview({ ...previewPayload, bio: '', sections: { ...family, photo: 'edit' } });
    expect(el.querySelector('[aria-label="Cambiar foto"]')).toBeNull();
  });

  it('shows no preview banner on a normal profile, and sends the teacher to /profile/teacher from Sobre mí', async () => {
    const el = await render({ ...base, viewer: 'self', bio: 'Hola', sections: { ...full, edit: 'self' } });
    expect(el.querySelector('[data-testid="preview-banner"]')).toBeNull();
    expect(el.querySelector('[data-testid="about"] a')?.getAttribute('href')).toBe('/profile/teacher');
  });
});

describe('Teacher profile — load stats (PPL-003-S05)', () => {
  const norm = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function openWith(payload: object, summary?: object) {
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
    const requests = http.match('/api/v1/teachers/T1/summary');
    if (summary) requests.forEach((r) => r.flush(summary));
    await fixture.whenStable();
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, requests: requests.length };
  }

  it('shows four cards under the office hours, with the values of the summary', async () => {
    const { el, requests } = await openWith(
      { ...base, officeHours: 'Lunes 3pm', sections: { ...full, stats: true } },
      { weeklyHours: 22, courses: 3, homeroom: true, students: 90, toGrade: 9 },
    );
    expect(requests).toBe(1);
    const cards = [...el.querySelectorAll('[data-testid="teacher-stats"] lib-stat-card')].map((c) => (c.textContent ?? '').replace(/\s+/g, ''));
    expect(cards).toEqual(['Horassemanales22', 'Cursos3Másungrupoconsejero', 'Estudiantes90Entodossuscursos', 'Porcalificar9Entregaspendientes']);
    const strip = el.querySelector('[data-testid="office-hours"]')!;
    expect(strip.compareDocumentPosition(el.querySelector('[data-testid="teacher-stats"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows "—" for a null stat', async () => {
    const { el } = await openWith(
      { ...base, sections: { ...full, stats: true } },
      { weeklyHours: null, courses: 0, homeroom: false, students: null, toGrade: null },
    );
    expect(norm(el.querySelector('[data-testid="stat-hours"]'))).toContain('—');
    expect(norm(el.querySelector('[data-testid="stat-students"]'))).toContain('—');
    expect(norm(el.querySelector('[data-testid="stat-toGrade"]'))).toContain('—');
    expect(norm(el.querySelector('[data-testid="stat-courses"]'))).toContain('0');
  });

  it('shows no stats row and asks for no summary when sections.stats is false', async () => {
    const { el, requests } = await openWith({ ...base, sections: { ...full, stats: false } });
    expect(el.querySelector('[data-testid="teacher-stats"]')).toBeNull();
    expect(requests).toBe(0);
  });
});
