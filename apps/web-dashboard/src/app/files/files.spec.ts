import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Modal, Toast } from '#/ui';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import Store from '../core/store';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import FileShareForm from './file-share-form';
import FilesPage from './files';
import { filesEn } from './i18n/files.en';
import { filesEs } from './i18n/files.es';
import { FILES_TEXTS } from './i18n/files.texts';

const SHARED = '/api/v1/files/shared-with-me';
const OWNED = '/api/v1/files/owned';
const COURSES = '/api/v1/courses/by-school/s1';
const SHARE = '/api/v1/files/share';
const SPANISH = differing(filesEs, filesEn);

const list = (data: object[]) => ({ data, meta: { total: data.length, page: 1, pageSize: 10, totalPages: 1 } });
const file = (id: string, access: 'VIEW' | 'EDIT' | null) => ({
  id,
  name: `Guide ${id}`,
  mimeType: 'application/pdf',
  size: 2048,
  updatedAt: '2026-12-01T12:00:00Z',
  access,
  owner: { id: 'u2', name: 'Hugo Paz', initials: 'HP', color: 'teal' },
  sharesCourses: [],
});
const targets = (ids: string[] = []) => ({
  COURSE: { ids, labels: Object.fromEntries(ids.map((id) => [id, `Course ${id}`])) },
  CLASS_GROUP: { ids: [], labels: {} },
  SCHOOL: { ids: [], labels: {} },
  USER: { ids: [], labels: {} },
});

describe('My files and sharing in Spanish and English (LOC-001-S16)', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const open = vi.fn((_component: unknown, _options: Record<string, unknown>) => ({ closed: of(false) }));

  const element = () => fixture.nativeElement as HTMLElement;
  const screen = () => screenText(element()).replace(/\u00a0/g, ' ');
  const shows = (...texts: string[]) => texts.forEach((text) => expect(screen()).toContain(text));
  const inEnglish = () => {
    expect(spanishLeft(screen(), SPANISH)).toEqual([]);
    expect(screen()).not.toMatch(RAW_KEY);
  };
  const button = (label: string) =>
    [...element().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() === label,
    ) as HTMLButtonElement;
  const switchTo = async (language: 'es' | 'en') => {
    const i18n = TestBed.inject(I18n);
    await i18n.load(language);
    i18n.activate(language);
    await serve(fixture, {});
  };
  async function render(component: Type<unknown>, answers: Record<string, unknown>, props: Record<string, unknown> = {}) {
    fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(props)) fixture.componentRef.setInput(name, value);
    await serve(fixture, answers);
  }

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/files.en')]);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Modal, useValue: { open } },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    await TestBed.inject(I18n).loadArea(FILES_TEXTS);
    toast.showSuccess.mockReset();
    toast.showError.mockReset();
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  describe('the page', () => {
    const page = (shared: unknown, owned: unknown = list([])) => render(FilesPage, { [SHARED]: shared, [OWNED]: owned });

    it('reads shared files in both languages @FR-LOC-001.7', async () => {
      await page(list([file('1', 'EDIT'), file('2', 'VIEW')]));
      shows('Archivos', 'Compartidos conmigo', 'Mis archivos', 'Propietario', 'Tamaño', 'Editar', 'Ver', '2.0 KB', 'Acciones para Guide 1');
      await switchTo('en');
      shows('Files', 'Shared with me', 'My files', 'Owner', 'Size', 'Can edit', 'Can view', '2.0 KB', 'Actions for Guide 1');
      inEnglish();
    });

    it('reads empty lists in English', async () => {
      await speakEnglish();
      await page(list([]));
      shows('No files have been shared with you yet', 'Files that others share with you will appear here.');
      button('My files').click();
      await serve(fixture, { [OWNED]: list([]) });
      shows('You haven’t uploaded any files yet');
      inEnglish();
    });

    it('offers to try a failed list again', async () => {
      await speakEnglish();
      await page(new Failure(500, { message: 'Boom' }));
      expect(screen()).not.toContain('Boom');
      button('Try again').click();
      await serve(fixture, { [SHARED]: list([file('1', 'VIEW')]) });
      shows('Guide 1');
    });

    it('says why a file can’t be opened', async () => {
      await page(list([file('1', 'VIEW')]));
      await speakEnglish();
      (fixture.componentInstance as FilesPage).openFile('1');
      http.expectOne('/api/v1/files/download-url').flush({ message: 'Boom' }, { status: 500, statusText: 'x' });
      expect(toast.showError).toHaveBeenCalledWith('Couldn’t open the file');
    });
  });

  describe('sharing', () => {
    const closed = vi.fn();
    const share = async (ids: string[] = [], courses: unknown = [{ id: 'c1', name: 'Art 7' }]) => {
      closed.mockReset();
      await render(FileShareForm, { [COURSES]: courses }, { data: { fileId: 'f1', shareTargets: targets(ids) } });
      (fixture.componentInstance as FileShareForm).closeModal.subscribe(closed);
    };
    const component = () => fixture.componentInstance as FileShareForm;
    // No `serve` here: it would take the request before the spec reads it.
    const send = async () => {
      (element().querySelector('form') as HTMLFormElement).requestSubmit();
      fixture.detectChanges();
    };
    const add = async (courseId: string) => {
      component().form.courseId().value.set(courseId);
      component().addTarget();
      await serve(fixture, {});
    };

    it('reads in both languages and keeps what was chosen when the language changes @FR-LOC-001.7', async () => {
      await share();
      shows('Compartir con', 'IDs de destino', 'Seleccionar curso', 'Agregar', 'Solo ver', 'Puede editar', 'Compartir');
      await add('c1');
      component().form.permission().value.set('EDIT');
      await switchTo('en');
      shows('Share with', 'Recipient IDs', 'Choose a course', 'Add', 'Can view', 'Can edit', 'Share', 'Remove Art 7');
      inEnglish();
      expect(component().targetIds()).toEqual(['c1']);
      expect(component().form.permission().value()).toBe('EDIT');
      http.expectNone(SHARE);
    });

    it('shares once on a double click', async () => {
      await share();
      await speakEnglish();
      await add('c1');
      await send();
      await send();
      http.expectOne(SHARE).flush({});
      expect(toast.showSuccess).toHaveBeenCalledWith('Changes saved');
      expect(closed).toHaveBeenCalledWith({ shared: true });
    });

    it('removes a share', async () => {
      await share(['c1', 'c2']);
      await speakEnglish();
      await serve(fixture, {});
      (element().querySelector('[aria-label="Remove Course c2"]') as HTMLButtonElement).click();
      await send();
      const request = http.expectOne('/api/v1/files/share/remove');
      expect(request.request.body).toEqual({ fileId: 'f1', targetType: 'COURSE', targetId: 'c2' });
      request.flush({});
      expect(closed).toHaveBeenCalledWith({ shared: true });
    });

    it.each([
      [403, 'You need edit access to share this file', 'You need edit access to share this file'],
      [500, 'Internal server error', 'Couldn’t update who has access'],
    ])('says why sharing failed (%i) and stays open', async (status, message, said) => {
      await share();
      await speakEnglish();
      await add('c1');
      await send();
      http.expectOne(SHARE).flush({ message }, { status, statusText: 'x' });
      await serve(fixture, {});
      expect(toast.showError).toHaveBeenCalledWith(said);
      expect(closed).not.toHaveBeenCalled();
      expect(component().targetIds()).toEqual(['c1']);
    });

    it('offers to try the courses again', async () => {
      await speakEnglish();
      await share([], new Failure(500, { message: 'Boom' }));
      await serve(fixture, {});
      shows('Couldn’t load the courses.');
      button('Try again').click();
      await serve(fixture, { [COURSES]: [{ id: 'c1', name: 'Art 7' }] });
      shows('Art 7');
    });
  });
});
