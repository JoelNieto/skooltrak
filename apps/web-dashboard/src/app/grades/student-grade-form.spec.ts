import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Toast } from '#/ui';
import { vi } from 'vitest';
import { provideI18n } from '../core/i18n/i18n';
import { gradebookEs } from '../gradebook/i18n/gradebook.es';
import StudentGradeForm from './student-grade-form';

const PUBLISHED_WHILE_TYPING = gradebookEs.publishedWhileTyping;

/** BR-ASM-001.8: the column was published after the grade page was read. */
describe('StudentGradeForm, a change refused for lack of a reason', () => {
  let fixture: ComponentFixture<StudentGradeForm>;
  let http: HttpTestingController;
  const toast = { showError: vi.fn(), showSuccess: vi.fn() };
  const PATCH = '/api/v1/student-grades';

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const type = async (selector: string, value: string) => {
    const field = el().querySelector(selector) as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  const submit = async () => {
    el().querySelector('form')?.dispatchEvent(new Event('submit'));
    await settle();
  };
  const refuse = async () => {
    http.expectOne(PATCH).flush({ message: 'Give the reason for the change' }, { status: 400, statusText: 'Bad Request' });
    await settle();
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting(), { provide: Toast, useValue: toast }],
    });
    fixture = TestBed.createComponent(StudentGradeForm);
    fixture.componentRef.setInput('data', {
      studentGrade: { id: 'SG1', gradeId: 'G1', score: 3, comments: null },
      metric: { minimum: 1, maximum: 5 },
      published: false,
    });
    http = TestBed.inject(HttpTestingController);
    await settle();
    await type('#score', '4');
    await submit();
  });

  it('shows the reason field, keeps what was typed and sends it with the reason', async () => {
    await refuse();
    http.expectOne('/api/v1/grades/G1').flush({ published: true });
    await settle();
    expect(toast.showError).toHaveBeenCalledWith(PUBLISHED_WHILE_TYPING);
    expect((el().querySelector('#score') as HTMLInputElement).value).toBe('4');

    await type('#reason', 'Error de transcripción');
    await submit();
    expect(http.expectOne(PATCH).request.body).toEqual({ id: 'SG1', score: 4, comments: '', reason: 'Error de transcripción' });
  });

  it('says what the server said when the column is still a draft', async () => {
    await refuse();
    http.expectOne('/api/v1/grades/G1').flush({ published: false });
    await settle();
    expect(toast.showError).toHaveBeenCalledWith('Give the reason for the change');
    expect(el().querySelector('#reason')).toBeNull();
  });
});
