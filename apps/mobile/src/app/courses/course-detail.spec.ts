import { ParentCourseDetailResponse } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CourseDetail } from './course-detail';

const URL = '/api/v1/home/parent/child/ana/courses/c-math';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function course(patch: Partial<ParentCourseDetailResponse> = {}): ParentCourseDetailResponse {
  return {
    student: {
      id: 'ana',
      name: 'Ana E2E',
      classGroup: { id: 'g', name: '7°A' },
      school: { id: 'sch-1', name: 'Colegio E2E' },
    },
    course: {
      id: 'c-math',
      name: 'Matemáticas 7° E2E',
      subjectName: 'Matemáticas',
      code: 'MAT',
      color: 'TEAL',
      icon: 'sigma',
      teacherName: 'Luis Herrera',
    },
    teacherUserId: 'user-luis',
    teacherImageUrl: null,
    canWrite: true,
    schedule: [
      { weekday: 'MONDAY', startTime: '07:30', endTime: '08:15', location: '' },
      { weekday: 'TUESDAY', startTime: '07:30', endTime: '08:15', location: '' },
    ],
    periods: [],
    period: null,
    scale: null,
    average: 4,
    band: 'EXCELLENT',
    attendance: { rate: 0.9, counts: { PRESENT: 9, ABSENT: 1 } },
    submissions: { handedIn: 1, total: 3 },
    work: [],
    grades: [],
    ...patch,
  };
}

/** DSG-001-S05: the course page's header, teacher card and figures. */
describe('CourseDetail (DSG-001-S05)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<CourseDetail>;

  async function render(body: ParentCourseDetailResponse): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [CourseDetail],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CourseDetail);
    fixture.componentRef.setInput('studentId', 'ana');
    fixture.componentRef.setInput('courseId', 'c-math');
    fixture.detectChanges();
    await flush();
    http.expectOne(URL).flush(body);
    http.match('/api/v1/communication/channels').forEach((r) => r.flush([]));
    await flush();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const q = (el: HTMLElement, selector: string) => el.querySelector<HTMLElement>(selector);
  const figure = (el: HTMLElement, caption: string) =>
    [...el.querySelectorAll<HTMLElement>('.figure')].find((f) => f.querySelector('.caption')?.textContent === caption);

  afterEach(() => http.verify());

  it('@FR-DSG-001.8 the header is the deep shade and the schedule links to Horario for the child', async () => {
    const el = await render(course());
    // jsdom drops var() in style values, so read what the header binds.
    expect(fixture.componentInstance['heroDeep']()).toBe('var(--color-course-teal-deep)');
    expect(fixture.componentInstance['heroInk']()).toBe('var(--color-course-teal-content)');
    const link = q(el, '[data-testid="course-schedule-link"]');
    expect(link?.tagName).toBe('A');
    expect(link?.getAttribute('href')).toBe('/schedule?child=ana');
    expect(link?.textContent).toContain('7:30');
    expect(link?.getAttribute('aria-label')).toMatch(/, ver horario$/);
    expect(link?.querySelector('ui-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(q(el, 'h1')?.textContent?.trim()).toBe('Matemáticas');
  });

  it('@FR-DSG-001.8 without a schedule the line reads Sin horario and is not a link', async () => {
    const el = await render(course({ schedule: [] }));
    expect(q(el, '[data-testid="course-schedule-link"]')).toBeNull();
    expect(q(el, '.head-sub')?.textContent?.trim()).toBe('Sin horario');
  });

  it('@FR-DSG-001.8 the teacher shows initials, then the photo when there is one, and initials again if it fails', async () => {
    const plain = await render(course());
    expect(q(plain, '[data-testid="teacher-avatar"]')?.querySelector('img')).toBeNull();
    expect(q(plain, '[data-testid="teacher-avatar"]')?.textContent?.trim()).toBe('LH');
    TestBed.resetTestingModule();

    const el = await render(course({ teacherImageUrl: 'https://img.test/luis.jpg' }));
    const avatar = q(el, '[data-testid="teacher-avatar"]');
    const img = avatar?.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://img.test/luis.jpg');
    expect(img?.getAttribute('alt')).toBe('');
    expect(avatar?.textContent?.trim()).toBe('LH'); // still in the DOM

    img?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(avatar?.querySelector('img')).toBeNull();
    expect(avatar?.querySelector('.hidden')).toBeNull();
    expect(avatar?.textContent?.trim()).toBe('LH');
  });

  it('@FR-DSG-001.9 the figures show their numbers, tabular, with the value above the caption', async () => {
    const el = await render(course());
    const values = [...el.querySelectorAll<HTMLElement>('[aria-label="Resumen del curso"] .value')].map((v) =>
      v.textContent?.replace(/\s/g, ''),
    );
    expect(values).toEqual(['4.0', '90%', '1/3']);
    expect(el.querySelectorAll('.value.type-num')).toHaveLength(3);
    expect(q(el, '.empty')).toBeNull();
    const first = figure(el, 'Promedio');
    expect(first?.firstElementChild?.classList.contains('value')).toBe(true);
  });

  it('@FR-DSG-001.9 an empty figure says why instead of a dash', async () => {
    const el = await render(
      course({
        average: null,
        band: null,
        attendance: { rate: null, counts: {} },
        submissions: { handedIn: 0, total: 0 },
      }),
    );
    expect(figure(el, 'Promedio')?.querySelector('.empty')?.textContent?.trim()).toBe('sin notas');
    expect(figure(el, 'Asistencia')?.querySelector('.empty')?.textContent?.trim()).toBe('sin registros');
    expect(figure(el, 'Entregas')?.querySelector('.empty')?.textContent?.trim()).toBe('sin entregas');
    expect(el.querySelector('[aria-label="Resumen del curso"] .value')).toBeNull();
    expect(el.querySelector('[aria-label="Resumen del curso"]')?.textContent).not.toContain('—');
  });
});
