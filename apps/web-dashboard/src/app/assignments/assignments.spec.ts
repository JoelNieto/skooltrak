import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { TableQuery } from '#/ui';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import Store from '../core/store';
import Assignments from './assignments';

describe('Assignments', () => {
  let component: Assignments;
  let fixture: ComponentFixture<Assignments>;

  beforeEach(async () => {
    const user = signal(null);
    await TestBed.configureTestingModule({
      imports: [Assignments],
      providers: [
        provideI18n(),
        provideRouter([]),
        { provide: Store, useValue: { currentSchoolId: signal('s1'), currentStudentGroupId: signal(undefined) } },
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            user,
            userName: computed(() => ''),
            userInitials: computed(() => ''),
            userColor: computed(() => undefined),
            themePreference: computed(() => undefined),
            isAdmin: computed(() => false),
            isTeacher: computed(() => false),
            isStudent: computed(() => false),
            isParent: computed(() => false),
            hasPermission: () => false,
            logout: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Assignments);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('search by key (ACA-003-S05)', () => {
    const row = (id: string, key: string, title: string, course = 'Matemáticas 7°') => ({
      id: `d-${id}`,
      date: '2026-12-08T12:00:00.000Z',
      classGroup: { name: '7°A' },
      assignment: {
        id,
        key,
        title,
        details: '',
        course: { name: course },
        teacher: { firstName: 'Tomás', fatherName: 'Docente' },
      },
    });
    const week = [
      row('a1', 'MAT7-12', 'Guía 4: fracciones'),
      row('a2', 'MAT7-13', 'Lectura', 'Lengua 7°'),
      row('a3', 'LEN7-2', 'Ensayo', 'Lengua 7°'),
    ];
    const el = () => fixture.nativeElement as HTMLElement;
    const keys = () => Array.from(el().querySelectorAll('tbody tr td:first-child .font-mono')).map((b) => b.textContent?.trim());
    const outside = () => el().querySelector('[data-testid="key-outside-week"]') as HTMLElement | null;

    async function load(rows = week) {
      TestBed.inject(HttpTestingController)
        .expectOne((r) => r.url === '/api/v1/assignments/dates/by-school')
        .flush(rows);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }
    async function search(text: string) {
      const { query } = component as unknown as { query: TableQuery };
      query.search.set(text);
      TestBed.tick(); // run the debounce effect now, so its timer starts
      // Wait for the search actually applied (not for rows), so "says nothing" still proves something.
      await vi.waitFor(
        () => {
          fixture.detectChanges();
          expect(query.term()).toBe(text);
        },
        { timeout: 3000 },
      );
    }

    it('offers the key in the placeholder', () => {
      expect(el().querySelector('input[type="search"], input')?.getAttribute('placeholder')).toBe(
        'Buscar por título, clave, curso o profesor',
      );
    });

    it('lists the rows whose key matches, in any case @FR-ACA-003.4', async () => {
      await load();
      expect(keys()).toEqual(['MAT7-12', 'MAT7-13', 'LEN7-2']);
      await search('mat7-1');
      expect(keys()).toEqual(['MAT7-12', 'MAT7-13']);
      await search('MAT7-12');
      expect(keys()).toEqual(['MAT7-12']);
      expect(outside()).toBeNull();
    });

    it('says a full key is not in this week, with a link that opens it @FR-ACA-003.4', async () => {
      await load();
      await search('mat7-3');
      expect(keys()).toEqual([]);
      const line = outside();
      expect(line?.textContent).toContain('MAT7-3 no está en esta semana');
      const link = line?.querySelector('a') as HTMLAnchorElement;
      expect(link.textContent?.trim()).toBe('Abrir MAT7-3');
      expect(link.getAttribute('href')).toBe('/assignments/MAT7-3');
    });

    it('says nothing for a partial key, free text or an empty box', async () => {
      await load();
      for (const text of ['mat7-', 'mat7', 'fracciones', '']) {
        await search(text);
        expect(outside()).toBeNull();
      }
    });

    it('says nothing while the week is still loading', async () => {
      await search('MAT7-3');
      expect(outside()).toBeNull();
      await load();
      await new Promise((resolve) => setTimeout(resolve, 500)); // the skeleton stays at least 400 ms
      fixture.detectChanges();
      expect(outside()).not.toBeNull();
    });
  });
});
