import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { provideI18n } from '../core/i18n/i18n';
import Auth from '../auth/auth';
import VerifyStudent from './verify-student';

describe('VerifyStudent', () => {
  let component: VerifyStudent;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => 'school-1' } } } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
        { provide: Auth, useValue: { reloadUser: vi.fn() } },
      ],
    });
    component = TestBed.runInInjectionContext(() => new VerifyStudent());
    backend = TestBed.inject(HttpTestingController);
    component.schoolId.set('school-1');
    component.formModel.set({ documentId: '8-123-4567' });
    component.verify(new Event('submit'));
  });

  it('sends the ID number that was typed', () => {
    const { request } = backend.expectOne('/api/v1/auth/request-join-school');

    expect(request.body).toEqual({ schoolId: 'school-1', requestedRole: 'STUDENT', documentId: '8-123-4567' });
    expect(() => request.serializeBody()).not.toThrow();
  });

  it("@FR-LOC-001.9 shows the API's text when it refuses", () => {
    backend
      .expectOne('/api/v1/auth/request-join-school')
      .flush({ message: 'No pre-registered student was found' }, { status: 404, statusText: 'Not Found' });

    expect(component['errorText']()).toBe('No pre-registered student was found');
  });

  it('keeps its own text when the API sent none', () => {
    backend.expectOne('/api/v1/auth/request-join-school').flush(null, { status: 502, statusText: 'Bad Gateway' });

    expect(component['errorText']()).toBe('Error al verificar el documento');
  });
});
