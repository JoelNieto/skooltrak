import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import Store from '../core/store';
import TeacherForm from './teacher-form';

/** PPL-003-S01: the form reads the nested `private` record and saves it where the backend expects it. */
const sections = (over: object) => ({ photo: 'view', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: 'full', ...over });
const teacher = (over: object) => ({
  id: 'T1',
  name: 'Tomás Rojas',
  initials: 'TR',
  firstName: 'Tomás',
  middleName: '',
  fatherName: 'Rojas',
  motherName: '',
  gender: 'MALE',
  about: 'Hola',
  officeHours: null,
  acceptsParentMessages: true,
  teacherSince: 2010,
  memberSince: null,
  user: { email: 'tomas@school.test', color: null },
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

async function open(payload: object) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: Store, useValue: { currentOrganizationId: () => 'org-1' } },
      { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(TeacherForm);
  fixture.componentRef.setInput('id', 'T1');
  fixture.detectChanges();
  http.expectOne('/api/v1/teachers/T1').flush(payload);
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, http, form: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
}

const save = async (form: TeacherForm) => {
  form.onSubmit(new Event('submit'));
  await new Promise((resolve) => setTimeout(resolve));
};

describe('TeacherForm — private details (PPL-003-S01)', () => {
  it('fills the personal fields from the nested private record', async () => {
    const { form } = await open({ ...teacher({}), sections: sections({}) });
    const value = form.teacherForm().value();
    expect(value).toMatchObject({
      documentId: '8-111-2222',
      birthDate: '1980-05-20',
      address: 'Av. 1',
      phoneNumber: '555-0001',
      personalEmail: 'tomas@personal.test',
      shareBirthday: false,
    });
  });

  it('shows no private fields, and sends none, when the caller cannot read them', async () => {
    const { form, http, el } = await open({ ...teacher({ private: undefined }), sections: sections({ private: 'none', birthday: 'none' }) });
    expect(el.querySelector('#documentId')).toBeNull();
    expect(el.querySelector('#shareBirthday')).toBeNull();
    await save(form);
    const patch = http.expectOne('/api/v1/teachers');
    for (const field of ['documentId', 'birthDate', 'address', 'phoneNumber', 'personalEmail', 'shareBirthday']) {
      expect(patch.request.body).not.toHaveProperty(field);
    }
    patch.flush({});
  });

  it('an admin editing sends the same flat fields as before, without the birthday switch, and no private call', async () => {
    const { form, http, el } = await open({ ...teacher({}), sections: sections({}) });
    expect(el.querySelector('#shareBirthday')).toBeNull();
    expect(el.querySelector('#shareBirthdayReadOnly')?.textContent).toContain('Cumpleaños visible para colegas: No');
    form.teacherForm.shareBirthday().value.set(true); // even if the model changed, the admin form never sends it
    await save(form);
    const patch = http.expectOne('/api/v1/teachers');
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toMatchObject({ id: 'T1', documentId: '8-111-2222', address: 'Av. 1', phoneNumber: '555-0001', personalEmail: 'tomas@personal.test' });
    expect(patch.request.body).not.toHaveProperty('shareBirthday');
    patch.flush({});
    http.expectNone('/api/v1/teachers/T1/private');
  });

  describe('the teacher editing themself', () => {
    const self = () => ({ ...teacher({}), sections: sections({ edit: 'self' }) });

    it('shows "Mostrar mi cumpleaños a mis colegas", off by default', async () => {
      const { el, form } = await open(self());
      expect(el.textContent).toContain('Mostrar mi cumpleaños a mis colegas');
      expect((el.querySelector('#shareBirthday') as HTMLInputElement).checked).toBe(false);
      expect(form.teacherForm.shareBirthday().value()).toBe(false);
    });

    it('saves the four private fields to PUT /teachers/:id/private and the rest to PATCH, nothing locked', async () => {
      const { form, http } = await open(self());
      form.teacherForm.shareBirthday().value.set(true);
      await save(form);
      const put = http.expectOne('/api/v1/teachers/T1/private');
      expect(put.request.method).toBe('PUT');
      expect(put.request.body).toEqual({ address: 'Av. 1', phoneNumber: '555-0001', personalEmail: 'tomas@personal.test', shareBirthday: true });
      put.flush({});
      await new Promise((resolve) => setTimeout(resolve));
      const patch = http.expectOne('/api/v1/teachers');
      expect(patch.request.body).toEqual({ id: 'T1', about: 'Hola', teacherSince: 2010, officeHours: '', acceptsParentMessages: true });
      patch.flush({});
    });
  });
});
