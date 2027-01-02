import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import GroupCourses from './group-courses';
import GroupHome, { weekStartOf } from './group-home';
import GroupStudents from './group-students';

const MAT = {
  id: 'c-mat',
  name: 'Matemática',
  code: 'MAT-7',
  shortName: 'MAT',
  color: null,
  subject: { id: 's-mat', name: 'Matemática', code: 'MAT', icon: 'calculator' },
  teacher: { id: 't1', firstName: 'Luis', fatherName: 'Castillo', user: { firstName: 'Luis', lastName: 'Castillo' } },
};

describe('weekStartOf', () => {
  it('gives the Monday of a school day, and the coming Monday on weekends', () => {
    expect(weekStartOf(new Date(2026, 11, 2, 10)).getDate()).toBe(30);
    expect(weekStartOf(new Date(2026, 11, 5, 10))).toEqual(new Date(2026, 11, 7));
    expect(weekStartOf(new Date(2026, 11, 6, 10))).toEqual(new Date(2026, 11, 7));
  });
});

describe('GroupHome', () => {
  let fixture: ComponentFixture<GroupHome>;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 2, 10, 0)); // Wednesday
    await TestBed.configureTestingModule({
      imports: [GroupHome],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18n(),
        { provide: Auth, useValue: { hasPermission: () => false } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(GroupHome);
    fixture.componentRef.setInput('groupId', 'g1');
    fixture.componentRef.setInput('groupName', '7°A');
    fixture.componentRef.setInput('schoolId', 'sch1');
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement;
    fixture.detectChanges();
    TestBed.tick();
    http.expectOne('/api/v1/groups-schedules/by-class-group/g1').flush([
      {
        id: 'a',
        classGroupId: 'g1',
        courseId: MAT.id,
        course: MAT,
        weekday: 'WEDNESDAY',
        startTime: '09:35',
        endTime: '10:20',
        location: 'Aula 204',
        remote: false,
        remoteLink: '',
        recess: false,
      },
    ]);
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

  it('shows the weekly schedule view', () => {
    expect(el.querySelector('app-group-schedule')).toBeTruthy();
    expect(el.querySelectorAll('.schedule-block')).toHaveLength(1);
  });

  it('lists what is due this week, flagging tomorrow', () => {
    const due = el.querySelector('[aria-labelledby="group-home-due"]')?.textContent ?? '';
    expect(due).toContain('30 nov – 4 dic');
    expect(due).toContain('Hoja de trabajo 4.2');
    expect(due).toContain('Jue · Mañana');
  });

  it('says when the group has no channel', () => {
    const channel = el.querySelector('[aria-labelledby="group-home-channel"]')?.textContent ?? '';
    expect(channel).toContain('Este grupo aún no tiene un canal.');
  });
});

describe('GroupStudents', () => {
  it('searches by name or document, ignoring accents', async () => {
    await TestBed.configureTestingModule({
      imports: [GroupStudents],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideI18n()],
    }).compileComponents();
    const fixture = TestBed.createComponent(GroupStudents);
    fixture.componentRef.setInput('students', [
      {
        id: 's1',
        firstName: 'José',
        fatherName: 'Pérez',
        documentId: '8-123-456',
        enrollmentStatus: 'ACTIVE',
        user: null,
      },
      {
        id: 's2',
        firstName: 'Ana',
        fatherName: 'Ruiz',
        documentId: '8-999-111',
        enrollmentStatus: 'RETIRED',
        user: null,
      },
    ]);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('li')).toHaveLength(2);
    expect(el.textContent).toContain('Retirado');
    fixture.componentInstance.search.set('jose');
    fixture.detectChanges();
    expect(el.querySelectorAll('li')).toHaveLength(1);
    expect(el.textContent).toContain('José Pérez');
  });
});

describe('GroupCourses', () => {
  it('shows each course with its code and teacher', async () => {
    await TestBed.configureTestingModule({
      imports: [GroupCourses],
      providers: [provideRouter([]), provideI18n()],
    }).compileComponents();
    const fixture = TestBed.createComponent(GroupCourses);
    fixture.componentRef.setInput('courses', [MAT]);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Matemática');
    expect(text).toContain('MAT-7');
    expect(text).toContain('Luis Castillo');
  });
});
