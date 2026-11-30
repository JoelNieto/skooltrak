import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import GroupHome from './group-home';

const course = (id: string, name: string, first: string) => ({
  id,
  name,
  code: id,
  shortName: id,
  color: null,
  subject: { id: `s-${id}`, name, code: id },
  teacher: { id: `t-${id}`, user: { firstName: first, lastName: 'Docente' } },
});
const MAT = course('c-mat', 'Matemática', 'Luis');
const CIE = course('c-cie', 'Ciencias', 'Marta');

const slot = (id: string, c: typeof MAT, weekday: string, startTime: string, endTime: string) => ({
  id,
  classGroupId: 'g1',
  courseId: c.id,
  course: c,
  weekday,
  startTime,
  endTime,
  location: 'Aula 204',
  remote: false,
  remoteLink: '',
  recess: false,
});

const SLOTS = [
  slot('m1', MAT, 'MONDAY', '07:00', '07:45'),
  slot('m2', CIE, 'MONDAY', '09:35', '10:20'),
  slot('w1', CIE, 'WEDNESDAY', '07:00', '07:45'),
  slot('w2', MAT, 'WEDNESDAY', '09:35', '10:20'),
];

describe('GroupHome', () => {
  let fixture: ComponentFixture<GroupHome>;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Wednesday, Dec 2 2026, 10:00: Math (09:35–10:20) is in progress.
    vi.setSystemTime(new Date(2026, 11, 2, 10, 0));
    await TestBed.configureTestingModule({
      imports: [GroupHome],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(GroupHome);
    fixture.componentRef.setInput('groupId', 'g1');
    fixture.componentRef.setInput('schoolId', 'sch1');
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement;
    fixture.detectChanges();
    TestBed.tick();
    http.expectOne('/api/v1/groups-schedules/by-class-group/g1').flush(SLOTS);
    http
      .expectOne((r) => r.url === '/api/v1/assignments/dates/by-school')
      .flush([
        {
          id: 'd1',
          date: new Date(2026, 11, 3, 12).toISOString(),
          assignment: {
            id: 'a1',
            title: 'Hoja de trabajo 4.2',
            course: { id: 'c-mat', name: 'Matemática' },
            teacher: { firstName: 'Luis', fatherName: 'Castillo' },
          },
        },
      ]);
    http.expectOne('/api/v1/communication/channels').flush([]);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('lays out the week by period, with the shared break between', () => {
    expect(el.textContent).toContain('30 nov – 4 dic 2026');
    expect(el.textContent).toContain('4 clases');
    expect(el.textContent).toContain('Recreo · 07:45 – 09:35');
  });

  it('highlights the class in progress and selects it by default', () => {
    const now = el.querySelector('[aria-label^="Matemática, en curso"]');
    expect(now).toBeTruthy();
    const card = el.querySelector('[aria-label="Clase seleccionada"]')?.textContent ?? '';
    expect(card).toContain('EN CURSO');
    expect(card).toContain('20 min restantes');
    expect(card).toContain('Hoja de trabajo 4.2');
  });

  it('lists what is due this week, flagging tomorrow', () => {
    const due = el.querySelector('[aria-labelledby="group-home-due"]')?.textContent ?? '';
    expect(due).toContain('Hoja de trabajo 4.2');
    expect(due).toContain('Jue · Mañana');
  });

  it('shows another class when picked', () => {
    (el.querySelector('[aria-label^="Ciencias, Marta Docente"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const card = el.querySelector('[aria-label="Clase seleccionada"]')?.textContent ?? '';
    expect(card).toContain('Ciencias');
    expect(card).toContain('YA TERMINÓ');
  });
});
