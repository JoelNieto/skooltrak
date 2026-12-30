import { Toast } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { screenText, spanishLeft } from '../testing/screen';
import { familyEs } from './i18n/family.es';
import ParentPortal from './parent-portal';

const ME = '/api/v1/parents/me';
const LINK = '/api/v1/auth/link-child';
const me = [
  {
    id: 'p',
    organizationId: 'o',
    students: [{ id: 'S1', firstName: 'Ana', fatherName: 'Pérez', school: null, classGroup: { id: 'g', name: '7°A' } }],
  },
];

describe('ParentPortal', () => {
  let fixture: ComponentFixture<ParentPortal>;
  let http: HttpTestingController;
  const showError = vi.fn();
  const showSuccess = vi.fn();
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => screenText(el());
  const button = (name: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === name) as HTMLButtonElement;

  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
    }
  };

  const render = async (parents: unknown = me) => {
    fixture = TestBed.createComponent(ParentPortal);
    await settle();
    http.expectOne(ME).flush(parents as object);
    await settle();
  };

  const submit = async (code: string) => {
    const input = el().querySelector('input') as HTMLInputElement;
    input.value = code;
    input.dispatchEvent(new Event('input'));
    await settle();
    button('Vincular').click();
    await settle();
  };

  const speakEnglish = async () => {
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
  };

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/family.en')]);
    showError.mockClear();
    showSuccess.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: { showError, showSuccess } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('lists the linked children in Spanish @FR-LOC-001.7', async () => {
    await render();

    for (const expected of [
      'Portal de padres',
      'Resumen rápido del progreso de tus hijos.',
      'Hijos vinculados',
      'Agregar hijo',
      'Ana Pérez',
      'Escuela',
      'Grupo: 7°A',
      'Ver perfil de Ana Pérez',
      'Ver perfil',
    ])
      expect(text()).toContain(expected);
  });

  it('says there are none yet', async () => {
    await render([]);
    expect(text()).toContain('Aún no tienes hijos vinculados. Usa "Agregar hijo" con el código de matrícula.');
  });

  it('says the children could not be loaded', async () => {
    fixture = TestBed.createComponent(ParentPortal);
    await settle();
    http.expectOne(ME).flush(null, { status: 500, statusText: 'Error' });
    await settle();

    expect(showError).toHaveBeenCalledWith('No se pudieron cargar tus hijos');
  });

  it('links a child by its enrollment code', async () => {
    await render([]);
    button('Agregar hijo').click();
    await settle();

    for (const expected of ['Ingresa el código de matrícula del estudiante.', 'Código de matrícula', 'Cancelar', 'Vincular'])
      expect(text()).toContain(expected);

    button('Vincular').click();
    await settle();
    expect(text()).toContain('El código es requerido');

    await submit('abc');
    const refused = http.expectOne(LINK);
    expect(refused.request.body).toEqual({ enrollmentCode: 'ABC' });
    refused.flush({ message: 'Código de matrícula inválido' }, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(text()).toContain('Código de matrícula inválido');

    await submit('abc');
    http.expectOne(LINK).flush({ status: 'LINKED' });
    await settle();
    expect(showSuccess).toHaveBeenCalledWith('Hijo vinculado');
    http.expectOne(ME).flush(me);
  });

  it('reads in English, the dialog and its messages included @FR-LOC-001.7', async () => {
    await speakEnglish();
    await render();
    for (const expected of [
      'Parent portal',
      'A quick look at your children’s progress.',
      'Linked children',
      'Add child',
      'School',
      'Group: 7°A',
      'View Ana Pérez’s profile',
      'View profile',
    ])
      expect(text()).toContain(expected);

    button('Add child').click();
    await settle();
    for (const expected of ['Enter the student’s enrollment code.', 'Enrollment code', 'Cancel', 'Link'])
      expect(text()).toContain(expected);
    button('Link').click();
    await settle();
    expect(text()).toContain('The code is required');
    expect(spanishLeft(text(), [familyEs.portal, familyEs.retry])).toEqual([]);
  });

  it('keeps the API’s reason, and says ours when there is none @FR-LOC-001.9', async () => {
    await speakEnglish();
    await render([]);
    expect(text()).toContain('You don’t have any linked children yet. Use “Add child” with the enrollment code.');
    button('Add child').click();
    await settle();
    const link = async () => {
      const input = el().querySelector('input') as HTMLInputElement;
      input.value = 'abc';
      input.dispatchEvent(new Event('input'));
      await settle();
      button('Link').click();
      await settle();
      return http.expectOne(LINK);
    };

    (await link()).flush({ message: 'Invalid enrollment code' }, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(text()).toContain('Invalid enrollment code');

    (await link()).error(new ProgressEvent('error'));
    await settle();
    expect(text()).toContain('Couldn’t link the student. Try again.');
    expect(text()).not.toContain('Http failure');

    (await link()).flush({ status: 'LINKED' });
    await settle();
    expect(showSuccess).toHaveBeenCalledWith('Child linked');
    http.expectOne(ME).flush(me);
  });
});
