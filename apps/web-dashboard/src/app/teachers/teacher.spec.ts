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

async function open(payload: object) {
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
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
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
    expect(text.replace(/\s+/g, ' ')).toContain('Cumpleaños 14 de marzo');
    expect(text).not.toContain('Documento de identidad');
    expect(text).not.toContain('Teléfono');
  });

  it('shows a colleague no birthday when the teacher does not share it', async () => {
    const text = await open({ ...base, sections: { ...colleague, birthday: 'none' } });
    expect(text).not.toContain('Cumpleaños');
    expect(text).not.toContain('Fecha de nacimiento');
  });
});
