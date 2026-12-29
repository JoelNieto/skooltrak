import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { screenText, spanishLeft } from '../testing/screen';
import { familyEs } from './i18n/family.es';
import ParentChildProgress from './parent-child-progress';
import { ParentContext } from './parent-context.service';

const GRADES = '/api/v1/students/S1/grades';
const courses = [
  {
    id: 'c1',
    subject: { name: 'Matemática' },
    grades: [{ bucketId: 'b', bucket: { weight: 1 }, studentGrades: [{ studentId: 'S1', score: '4.5', comment: 'Bien' }] }],
  },
  { id: 'c2', grades: [] },
];

describe('ParentChildProgress', () => {
  let fixture: ComponentFixture<ParentChildProgress>;
  let http: HttpTestingController;
  const text = () => screenText(fixture.nativeElement);

  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
    }
  };

  const render = async (selected = true) => {
    if (selected)
      TestBed.inject(ParentContext).select({ studentId: 'S1', name: 'Ana Pérez', schoolId: 's', schoolName: 'Colegio', organizationId: 'o' });
    fixture = TestBed.createComponent(ParentChildProgress);
    await settle();
  };

  const speakEnglish = async () => {
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
  };

  beforeEach(async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/family.en')]);
    TestBed.configureTestingModule({
      providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('reads in Spanish @FR-LOC-001.7', async () => {
    await render();
    http.expectOne(GRADES).flush(courses);
    await settle();

    for (const expected of [
      'Progreso del estudiante',
      'Ana Pérez · Colegio',
      'Volver',
      'Promedio',
      'Último corte',
      'Materias',
      'Cursos activos',
      'Escuela',
      'Contexto del hijo',
      'Calificaciones por materia',
      'Materia | Nota | Comentario',
      'Matemática | 4.5 | Bien',
      'Materia | —',
    ])
      expect(text()).toContain(expected);
  });

  it('says there are no published grades', async () => {
    await render();
    http.expectOne(GRADES).flush([]);
    await settle();

    expect(text()).toContain('Sin calificaciones publicadas.');
  });

  it('asks to choose a child first', async () => {
    await render(false);

    expect(text()).toContain('Detalle de calificaciones');
    expect(text()).toContain('Selecciona un hijo desde el portal para ver su progreso.');
    http.expectNone(GRADES);
  });

  it('reads in English @FR-LOC-001.7 @BR-LOC-001.8', async () => {
    await speakEnglish();
    await render();
    http.expectOne(GRADES).flush(courses);
    await settle();

    for (const expected of [
      'Student progress',
      'Ana Pérez · Colegio',
      'Back',
      'Latest grading',
      'Active courses',
      'Your child’s school',
      'Grades by subject',
      'Subject | Grade | Comment',
      'Matemática | 4.5 | Bien',
      'Subject | —',
    ])
      expect(text()).toContain(expected);
    expect(spanishLeft(text(), familyEs.progress)).toEqual([]);
  });

  it('says the grades couldn’t be loaded, and retries, instead of saying there are none', async () => {
    await render();
    http.expectOne(GRADES).flush(null, { status: 500, statusText: 'Error' });
    await settle();
    expect(text()).toContain('No se pudieron cargar las calificaciones.');
    expect(text()).not.toContain('Sin calificaciones publicadas.');

    await speakEnglish();
    await settle();
    expect(text()).toContain('Couldn’t load the grades.');
    expect(spanishLeft(text(), [familyEs.progress, familyEs.retry])).toEqual([]);

    (fixture.nativeElement.querySelector('[role="alert"] button') as HTMLButtonElement).click();
    http.expectOne(GRADES).flush(courses);
    await settle();
    expect(text()).toContain('Grades by subject');
    expect(text()).not.toContain('Couldn’t load the grades.');
  });
});
