import { assignmentsEn } from './i18n/assignments.en';
import { assignmentsEs } from './i18n/assignments.es';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Toast } from '#/ui';
import { provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { RAW_KEY, speakEnglish } from '../testing/language';

import { Failure, serve } from '../testing/serve';
import { fileOf } from '../testing/file';
import AssignmentSubmissionForm from './assignment-submission-form';

const MINE = '/api/v1/assignment-submissions/mine';
const submission = {
  id: 'sub1',
  submittedAt: '2026-12-20T17:00:00Z',
  file: { id: 'f1', name: 'informe.pdf', mimeType: 'application/pdf', size: 340 * 1024 },
};

describe('AssignmentSubmissionForm', () => {
  let fixture: ComponentFixture<AssignmentSubmissionForm>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => screenText(el());

  const render = async (mine: unknown) => {
    fixture = TestBed.createComponent(AssignmentSubmissionForm);
    fixture.componentRef.setInput('assignmentId', 'a1');
    await serve(fixture, { [MINE]: mine });
  };
  const choose = () => {
    fixture.componentInstance.onFilesChange([{ file: fileOf('informe.pdf') }]);
    fixture.detectChanges();
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('shows the hand-in in Spanish @FR-LOC-001.7', async () => {
    await render(submission);

    expect(text()).toContain('Entrega completada');
    expect(text()).toMatch(/Entregaste el 20 dic 2026/);
    expect(text()).toContain('informe.pdf');
    expect(text()).toContain('340 KB');
    expect(text()).toContain('¿Deseas reemplazar tu entrega? Elimina el archivo actual y sube uno nuevo.');
  });

  it('asks for a file, in Spanish, when there is no hand-in', async () => {
    await render(null);

    expect(text()).toContain('Seleccionar archivo');
    expect(text()).toContain('Tamaño máximo: 50 MB');
    choose();
    expect(text()).toContain('Entregar tarea');

    fixture.componentInstance.selectedFiles.set([]);
    await fixture.componentInstance.submitAssignment();
    expect(toast.showError).toHaveBeenCalledWith('Selecciona un archivo para entregar.');
  });

  it('says in Spanish that the hand-in was deleted or not', async () => {
    await render(submission);

    fixture.componentInstance.deleteSubmission('sub1');
    http.expectOne('/api/v1/assignment-submissions/sub1').flush(true);
    await tick();
    expect(toast.showSuccess).toHaveBeenCalledWith('Entrega eliminada.');
  });

  const inEnglish = () => {
    expect(spanishLeft(text(), differing(assignmentsEs, assignmentsEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  };
  const UPLOAD = '/api/v1/assignment-submissions/upload-url';
  const SUBMIT = '/api/v1/assignment-submissions';
  const upload = { uploadUrl: 'https://storage.example/put', storageKey: 'k' };

  const handIn = async (storage: () => Promise<unknown>, after?: () => void) => {
    vi.stubGlobal('fetch', vi.fn(storage));
    const sent = fixture.componentInstance.submitAssignment();
    http.expectOne(UPLOAD).flush(upload);
    await tick();
    after?.();
    await sent;
    vi.unstubAllGlobals();
  };

  it('shows the hand-in in English, with named buttons @FR-LOC-001.7', async () => {
    await speakEnglish();
    await render(submission);

    expect(text()).toContain('Submitted');
    expect(text()).toMatch(/You submitted it on Dec 20, 2026/);
    expect(text()).toContain('Want to replace your submission? Delete the current file and upload a new one.');
    expect(el().querySelector('[aria-label="Download informe.pdf"]')).not.toBeNull();
    expect(el().querySelector('[aria-label="Delete informe.pdf"]')).not.toBeNull();
    inEnglish();
  });

  it('gives the API’s reason when a hand-in is refused @FR-LOC-001.7', async () => {
    await speakEnglish();
    await render(null);
    choose();
    expect(text()).toContain('Hand in assignment');
    inEnglish();

    const sent = fixture.componentInstance.submitAssignment();
    http
      .expectOne(UPLOAD)
      .flush({ message: 'You’re not enrolled in this course' }, { status: 403, statusText: 'Forbidden' });
    await sent;
    expect(toast.showError).toHaveBeenLastCalledWith('You’re not enrolled in this course');
  });

  it.each([
    ['a refusal of storage', () => Promise.resolve({ ok: false })],
    ['a lost connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('says the file could not be uploaded after %s', async (_name, storage) => {
    await speakEnglish();
    await render(null);
    choose();
    await handIn(storage);

    expect(toast.showError).toHaveBeenCalledExactlyOnceWith('Couldn’t upload the file.');
    http.expectNone(SUBMIT);
    expect(fixture.componentInstance.isUploading()).toBe(false);
  });

  it('says it was handed in, or our own line when the API gives no reason', async () => {
    await speakEnglish();
    await render(null);
    choose();
    await handIn(
      () => Promise.resolve({ ok: true }),
      () => http.expectOne(SUBMIT).flush(null, { status: 500, statusText: 'Error' }),
    );
    expect(toast.showError).toHaveBeenLastCalledWith('Couldn’t hand in the assignment.');

    await handIn(
      () => Promise.resolve({ ok: true }),
      () => http.expectOne(SUBMIT).flush({}),
    );
    expect(toast.showSuccess).toHaveBeenLastCalledWith('Assignment handed in.');
  });

  it('gives the reason a deletion or a download is refused', async () => {
    await speakEnglish();
    await render(submission);

    fixture.componentInstance.deleteSubmission('sub1');
    http
      .expectOne(`${SUBMIT}/sub1`)
      .flush({ message: 'Submission not found' }, { status: 404, statusText: 'Not Found' });
    await tick();
    expect(toast.showError).toHaveBeenLastCalledWith('Submission not found');

    fixture.componentInstance.downloadFile('f1');
    http.expectOne(`${SUBMIT}/download-url/f1`).flush(null, { status: 500, statusText: 'Error' });
    await tick();
    expect(toast.showError).toHaveBeenLastCalledWith('Couldn’t download the file.');
  });

  it('offers a retry, not the dropzone, when the hand-in cannot be read', async () => {
    await render(new Failure());
    expect(text()).toContain('No se pudo cargar tu entrega.');
    expect(el().querySelector('app-assignment-dropzone')).toBeNull();

    await speakEnglish();
    fixture.detectChanges();
    expect(text()).toContain('Couldn’t load your submission.');
    inEnglish();

    [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Try again'))?.click();
    await serve(fixture, { [MINE]: submission });
    expect(text()).toContain('Submitted');
  });
});
