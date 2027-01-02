import { provideI18n } from '../../core/i18n/i18n';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Toast } from '#/ui';
import Store from '../../core/store';
import { serve } from '../../testing/serve';
import CoursesStep from './courses';
import DegreesStep from './degrees';
import GroupsStep from './groups';
import StudyPlansStep from './study-plans';

const PLAN = { id: 'p1', name: '1° Primaria' };
/** What the steps load. The school comes from the API: the store holds none, as after a reload. */
const LOADS = {
  '/api/v1/schools': [{ id: 's1', name: 'Norte' }],
  '/api/v1/grade-metrics': [],
  '/api/v1/degrees/by-school': [{ id: 'd1', name: 'Primaria' }],
  '/api/v1/study-plans/by-school': [PLAN],
  '/api/v1/subjects': { data: [{ id: 'm1', name: 'Historia' }] },
};

type Step = DegreesStep | StudyPlansStep | CoursesStep | GroupsStep;

const CASES: {
  name: string;
  component: Type<Step>;
  url: string;
  main: string;
  another: string;
  fill: (screen: Screen) => void;
  body: object;
  answer: object;
}[] = [
  {
    name: 'degrees',
    component: DegreesStep,
    url: '/api/v1/degrees',
    main: 'Guardar y Continuar',
    another: 'Agregar otro',
    fill: (screen) => {
      screen.type('#name', 'Primaria');
      screen.type('#shortName', 'PRI');
    },
    body: { name: 'Primaria', shortName: 'PRI', schoolId: 's1', gradeMetricId: null },
    answer: { id: 'd1', name: 'Primaria' },
  },
  {
    name: 'study plans',
    component: StudyPlansStep,
    url: '/api/v1/study-plans/bulk',
    main: 'Crear y Continuar',
    another: 'Crear y agregar otro nivel',
    fill: (screen) => screen.type('#degreeId', 'd1'),
    body: { schoolId: 's1', degreeId: 'd1', fromLevel: 1, toLevel: 6 },
    answer: { created: [PLAN], skipped: [] },
  },
  {
    name: 'courses',
    component: CoursesStep,
    url: '/api/v1/courses',
    main: 'Guardar y Continuar',
    another: 'Agregar otro',
    fill: (screen) => {
      screen.type('#studyPlanId', 'p1');
      // The picker's overlay needs a layout; its value is set as picking an option would.
      (screen.fixture.componentInstance as CoursesStep).form.subjectId().value.set('m1');
      screen.type('#code', 'HIS-1');
    },
    body: { studyPlanId: 'p1', subjectId: 'm1', code: 'HIS-1', schoolId: 's1' },
    answer: { id: 'c1', name: 'Historia' },
  },
  {
    name: 'groups',
    component: GroupsStep,
    url: '/api/v1/class-groups',
    main: 'Finalizar',
    another: 'Agregar otro',
    fill: (screen) => {
      screen.type('#studyPlanId', 'p1');
      screen.type('#name', 'Grupo A');
    },
    body: { studyPlanId: 'p1', name: 'Grupo A', active: true, schoolId: 's1' },
    answer: { id: 'g1', name: 'Grupo A' },
  },
];

class Screen {
  completed = 0;

  private constructor(readonly fixture: ComponentFixture<Step>) {
    fixture.componentInstance.completed.subscribe(() => this.completed++);
  }

  static async open(component: Type<Step>): Promise<Screen> {
    const screen = new Screen(TestBed.createComponent(component));
    await serve(screen.fixture, LOADS);
    return screen;
  }

  private get root(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  control(selector: string): HTMLInputElement {
    return this.root.querySelector(selector) as HTMLInputElement;
  }

  /** As a person does it: fill the control and leave it, so that it counts as touched. */
  type(selector: string, value: string): void {
    const control = this.control(selector);
    control.value = value;
    control.dispatchEvent(new Event('input'));
    control.dispatchEvent(new Event('change'));
    control.dispatchEvent(new Event('blur'));
    this.fixture.detectChanges();
  }

  press(label: string): void {
    const button = Array.from(this.root.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
    expect(button, label).toBeDefined();
    button?.click();
    this.fixture.detectChanges();
  }

  errors(): number {
    return this.root.querySelectorAll('.ui-field-error, [aria-invalid="true"]').length;
  }
}

describe.each(CASES)('Setup wizard, $name step', ({ component, url, main, another, fill, body, answer }) => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18n(),
        { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
        { provide: Store, useValue: { currentSchoolId: signal(undefined), currentOrganizationId: signal(undefined) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  const save = async (screen: Screen) => {
    const request = http.expectOne((r) => r.method === 'POST' && r.url === url);
    expect(request.request.body).toEqual(body);
    request.flush(answer);
    await serve(screen.fixture, LOADS);
  };

  it(`“${main}” saves and completes the step`, async () => {
    const screen = await Screen.open(component);
    fill(screen);
    screen.press(main);
    await save(screen);
    expect(screen.completed).toBe(1);
  });

  it(`“${another}” saves, stays, and leaves an empty form that saves again`, async () => {
    const screen = await Screen.open(component);
    fill(screen);
    screen.press(another);
    await save(screen);
    expect(screen.completed).toBe(0);
    expect(screen.errors()).toBe(0);
    for (const input of ['#name', '#shortName', '#code', '#degreeId', '#studyPlanId', 'input[ngCombobox]']) {
      expect(screen.control(input)?.value ?? '', input).toBe('');
    }

    fill(screen);
    screen.press(another);
    await save(screen);
    expect(screen.completed).toBe(0);
  });
});
