import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import Auth from '../auth/auth';
import { provideI18n } from './i18n/i18n';
import { CommandPalette, CommandPaletteDialog } from './command-palette';
import { NavPages } from './nav-pages';

const PAGES = [
  { label: 'Inicio', icon: 'house', link: ['/', 'home'] },
  { label: 'Asignaciones', icon: 'bookmark', link: ['/', 'assignments'] },
  { label: 'Alumnos', icon: 'users', link: ['/', 'students'] },
  { label: 'Canales', icon: 'megaphone', link: ['/', 'communication', 'channels'] },
  { label: 'Calificaciones', icon: 'star', link: ['/', 'grades'] },
];

const ALL_PERMISSIONS = ['VIEW_STUDENTS', 'VIEW_COURSES', 'VIEW_ASSIGNMENTS', 'VIEW_CLASS_GROUPS'];

describe('CommandPalette (DSG-001-S09)', () => {
  const role = signal<string | undefined>('ORG_ADMIN');
  const permissions = signal<string[]>(ALL_PERMISSIONS);
  let http: HttpTestingController;
  let router: Router;
  let palette: CommandPalette;
  let fixture: ComponentFixture<CommandPaletteDialog>;

  const el = () => fixture.nativeElement as HTMLElement;
  const input = () => el().querySelector('input') as HTMLInputElement;

  async function type(text: string) {
    input().value = text;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function press(key: string, init: KeyboardEventInit = {}) {
    input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    fixture.detectChanges();
  }

  const groupTitles = () =>
    Array.from(el().querySelectorAll('[role="group"] > [role="presentation"]')).map((h) => h.textContent?.trim());
  const optionTexts = () =>
    Array.from(el().querySelectorAll('[role="option"]:not([aria-disabled])')).map((o) =>
      (o.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );

  /** Opens the palette and flushes the first render. */
  function open() {
    palette.show();
    fixture.detectChanges();
  }

  const requested = () => http.match(() => true);

  beforeEach(() => {
    vi.useFakeTimers();
    role.set('ORG_ADMIN');
    permissions.set(ALL_PERMISSIONS);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            role,
            hasPermission: (p: string) => role() === 'ORG_ADMIN' || permissions().includes(p),
          },
        },
        { provide: NavPages, useValue: { pages: signal(PAGES) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    palette = TestBed.inject(CommandPalette);
    fixture = TestBed.createComponent(CommandPaletteDialog);
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  describe('who gets which results', () => {
    it('gives admins and teachers every kind', () => {
      expect(palette.kinds()).toEqual(['students', 'courses', 'assignments', 'groups']);
      role.set('TEACHER');
      permissions.set(ALL_PERMISSIONS);
      expect(palette.kinds()).toEqual(['students', 'courses', 'assignments', 'groups']);
    });

    it('asks office staff for groups only, never students or courses', () => {
      role.set('STAFF');
      permissions.set(['VIEW_STUDENTS', 'VIEW_CLASS_GROUPS']);
      expect(palette.available()).toBe(true);
      expect(palette.kinds()).toEqual(['groups']);
    });

    it('asks only for the kinds the user holds the permission for', () => {
      role.set('TEACHER');
      permissions.set(['VIEW_COURSES']);
      expect(palette.kinds()).toEqual(['courses']);
    });

    it('gives students and parents no palette', () => {
      for (const r of ['STUDENT', 'PARENT', undefined]) {
        role.set(r);
        expect(palette.available()).toBe(false);
        expect(palette.kinds()).toEqual([]);
      }
      palette.show();
      expect(palette.isOpen()).toBe(false);
    });
  });

  describe('shortcut', () => {
    const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { key: 'k', cancelable: true, ...init });

    it('toggles on Ctrl K and ⌘K and prevents the browser default', () => {
      const first = key({ ctrlKey: true });
      palette.onKeydown(first);
      expect(palette.isOpen()).toBe(true);
      expect(first.defaultPrevented).toBe(true);
      palette.onKeydown(key({ metaKey: true }));
      expect(palette.isOpen()).toBe(false);
    });

    it('ignores plain K, an IME composition and users without a palette', () => {
      palette.onKeydown(key({}));
      palette.onKeydown(key({ ctrlKey: true, isComposing: true }));
      expect(palette.isOpen()).toBe(false);
      role.set('PARENT');
      const event = key({ ctrlKey: true });
      palette.onKeydown(event);
      expect(palette.isOpen()).toBe(false);
      expect(event.defaultPrevented).toBe(false);
    });
  });

  describe('pages', () => {
    it('lists the user pages when the field is empty', () => {
      open();
      expect(groupTitles()).toEqual(['Páginas']);
      expect(optionTexts()).toEqual(['Inicio', 'Asignaciones', 'Alumnos', 'Canales', 'Calificaciones']);
      expect(requested()).toHaveLength(0);
    });

    it('filters pages as you type, ignoring accents and case, without a request', async () => {
      open();
      await type('asig');
      expect(optionTexts()).toEqual(['Asignaciones']);
      expect(requested()).toHaveLength(0);
    });
  });

  describe('page matching', () => {
    it('matches the start of a word, not any substring', async () => {
      open();
      await type('Ana');
      expect(optionTexts()).toEqual([]);
      await type('lumn');
      expect(optionTexts()).toEqual([]);
      await type('alum');
      expect(optionTexts()).toEqual(['Alumnos']);
    });

    it('ignores accents and case', async () => {
      open();
      await type('calificacion');
      expect(optionTexts()).toEqual(['Calificaciones']);
    });
  });

  describe('searching', () => {
    it('does not ask the endpoints for fewer than 2 characters', async () => {
      open();
      await type('A');
      await vi.advanceTimersByTimeAsync(500);
      expect(requested()).toHaveLength(0);
    });

    it('asks each allowed endpoint for 5 results after a 200 ms pause', async () => {
      open();
      await type('Ana');
      await vi.advanceTimersByTimeAsync(199);
      expect(requested()).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      const calls = requested();
      expect(calls.map((c) => c.request.url).sort()).toEqual([
        '/api/v1/assignments/mentionable',
        '/api/v1/class-groups',
        '/api/v1/courses',
        '/api/v1/students',
      ]);
      for (const c of calls) {
        expect(c.request.params.get('search')).toBe('Ana');
        // `mentionable` answers an array with its own cap; the palette trims it to 5.
        expect(c.request.params.get('pageSize')).toBe(c.request.url.endsWith('mentionable') ? null : '5');
      }
    });

    it('asks only for groups when that is all the user may see', async () => {
      role.set('STAFF');
      permissions.set(['VIEW_CLASS_GROUPS']);
      open();
      await type('7°A');
      await vi.advanceTimersByTimeAsync(200);
      expect(requested().map((c) => c.request.url)).toEqual(['/api/v1/class-groups']);
    });

    it('cancels the request of an earlier keystroke', async () => {
      open();
      await type('Ana');
      await vi.advanceTimersByTimeAsync(200);
      const stale = http.expectOne((r) => r.url === '/api/v1/students');
      await type('Anab');
      await vi.advanceTimersByTimeAsync(200);
      expect(stale.cancelled).toBe(true);
      expect(http.expectOne((r) => r.url === '/api/v1/students').request.params.get('search')).toBe('Anab');
    });

    it('shows each result under its group with a line of context', async () => {
      open();
      await type('7');
      await vi.advanceTimersByTimeAsync(200);
      // "7" is one character: nothing was asked yet
      await type('7°');
      await vi.advanceTimersByTimeAsync(200);
      http
        .expectOne((r) => r.url === '/api/v1/students')
        .flush({ data: [{ id: 's1', name: 'Ana E2E', classGroup: { name: '7°A E2E' } }] });
      http
        .expectOne((r) => r.url === '/api/v1/courses')
        .flush({
          data: [
            {
              id: 'c1',
              name: 'Matemáticas 7° E2E',
              studyPlan: { name: '7° E2E' },
              teacher: { firstName: 'Tomás', fatherName: 'Docente' },
            },
          ],
        });
      http
        .expectOne((r) => r.url === '/api/v1/class-groups')
        .flush({ data: [{ id: 'g1', name: '7°A E2E', studyPlan: { name: '7° E2E' } }] });
      http.expectOne((r) => r.url === '/api/v1/assignments/mentionable').flush([]);
      fixture.detectChanges();
      expect(groupTitles()).toEqual(['Alumnos', 'Cursos', 'Grupos']);
      expect(optionTexts()).toEqual(['Ana E2E7°A E2E', 'Matemáticas 7° E2E7° E2E · Tomás Docente', '7°A E2E7° E2E']);
    });

    it('says "Sin resultados" when nothing matches anywhere', async () => {
      open();
      await type('zzz');
      await vi.advanceTimersByTimeAsync(200);
      for (const c of requested()) c.flush(c.request.url.endsWith('mentionable') ? [] : { data: [] });
      fixture.detectChanges();
      expect(el().textContent).toContain('Sin resultados para «zzz»');
      expect(el().querySelectorAll('[role="option"]')).toHaveLength(0);
    });

    it('does not say "Sin resultados" while the answers are pending', async () => {
      open();
      await type('zzz');
      await vi.advanceTimersByTimeAsync(200);
      expect(el().textContent).not.toContain('Sin resultados');
    });

    it('shows one failed group without hiding the others', async () => {
      open();
      await type('Ana');
      await vi.advanceTimersByTimeAsync(200);
      http.expectOne((r) => r.url === '/api/v1/students').flush('boom', { status: 500, statusText: 'Server Error' });
      http.expectOne((r) => r.url === '/api/v1/courses').flush({ data: [{ id: 'c1', name: 'Anatomía' }] });
      http.expectOne((r) => r.url === '/api/v1/class-groups').flush({ data: [] });
      fixture.detectChanges();
      expect(el().textContent).toContain('No se pudo buscar en Alumnos');
      expect(groupTitles()).toEqual(['Alumnos', 'Cursos']);
      expect(optionTexts()).toContain('Anatomía');
    });
  });

  describe('assignments (ACA-003-S05)', () => {
    const fracciones = { id: 'a1', key: 'MAT7-12', title: 'Guía 4: fracciones', courseName: 'Matemáticas 7°' };
    const other = { id: 'a2', key: 'MAT7-120', title: 'Guía 9', courseName: 'Matemáticas 7°' };
    const mentionable = () => http.expectOne((r) => r.url === '/api/v1/assignments/mentionable');

    /** Types `text`, waits out the pause and answers every endpoint but `mentionable` with nothing. */
    async function search(text: string) {
      open();
      await type(text);
      await vi.advanceTimersByTimeAsync(200);
      for (const c of http.match((r) => r.url !== '/api/v1/assignments/mentionable')) c.flush({ data: [] });
    }

    it('asks for the kind only with VIEW_ASSIGNMENTS; office staff get no request and no group @FR-ACA-003.5', async () => {
      role.set('TEACHER');
      permissions.set(['VIEW_STUDENTS', 'VIEW_COURSES']);
      expect(palette.kinds()).toEqual(['students', 'courses']);
      role.set('STAFF');
      permissions.set(['VIEW_STUDENTS', 'VIEW_CLASS_GROUPS']);
      expect(palette.kinds()).toEqual(['groups']);
      open();
      await type('mat7-12');
      await vi.advanceTimersByTimeAsync(200);
      expect(requested().map((c) => c.request.url)).toEqual(['/api/v1/class-groups']);
      expect(groupTitles()).not.toContain('Asignaciones');
    });

    it('asks mentionable with the query only, no context', async () => {
      await search('mat7-12');
      const req = mentionable();
      expect(req.request.params.keys()).toEqual(['search']);
      expect(req.request.params.get('search')).toBe('mat7-12');
      req.flush([]);
    });

    it('lists the title with "KEY · course" and opens /assignments/{KEY} @FR-ACA-003.5', async () => {
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      await search('mat7-12');
      mentionable().flush([fracciones]);
      fixture.detectChanges();
      expect(groupTitles()).toEqual(['Asignaciones']);
      expect(optionTexts()).toEqual(['Guía 4: fracciones' + 'MAT7-12 · Matemáticas 7°']);
      press('Enter');
      expect(navigate).toHaveBeenCalledWith(['/assignments', 'MAT7-12']);
      expect(palette.isOpen()).toBe(false);
    });

    it('puts the exact full key first, whatever the order of the answer', async () => {
      await search('mat7-12');
      mentionable().flush([other, fracciones]);
      fixture.detectChanges();
      expect(optionTexts()).toEqual([
        'Guía 4: fraccionesMAT7-12 · Matemáticas 7°',
        'Guía 9MAT7-120 · Matemáticas 7°',
      ]);
      expect(input().getAttribute('aria-activedescendant')).toBe('command-palette-assignments-a1');
    });

    it('keeps the answer order when the query is not a whole key, and shows at most 5', async () => {
      await search('guía');
      mentionable().flush(
        Array.from({ length: 8 }, (_, i) => ({ id: `a${i}`, key: `MAT7-${i + 1}`, title: `Guía ${i}`, courseName: 'M' })),
      );
      fixture.detectChanges();
      expect(optionTexts().map((t) => t.slice(0, 6))).toEqual(['Guía 0', 'Guía 1', 'Guía 2', 'Guía 3', 'Guía 4']);
    });

    it('shows a failed Asignaciones group without hiding the others @FR-ACA-003.5', async () => {
      open();
      await type('Ana');
      await vi.advanceTimersByTimeAsync(200);
      mentionable().flush('boom', { status: 500, statusText: 'Server Error' });
      http.expectOne((r) => r.url === '/api/v1/students').flush({ data: [{ id: 's1', name: 'Ana E2E' }] });
      http.expectOne((r) => r.url === '/api/v1/courses').flush({ data: [] });
      http.expectOne((r) => r.url === '/api/v1/class-groups').flush({ data: [] });
      fixture.detectChanges();
      expect(el().textContent).toContain('No se pudo buscar en Asignaciones');
      expect(groupTitles()).toEqual(['Alumnos', 'Asignaciones']);
      expect(optionTexts()).toContain('Ana E2E');
    });

    it('does not fail the group when another kind fails', async () => {
      open();
      await type('Ana');
      await vi.advanceTimersByTimeAsync(200);
      http.expectOne((r) => r.url === '/api/v1/students').flush('boom', { status: 500, statusText: 'Server Error' });
      http.expectOne((r) => r.url === '/api/v1/courses').flush({ data: [] });
      http.expectOne((r) => r.url === '/api/v1/class-groups').flush({ data: [] });
      mentionable().flush([fracciones]);
      fixture.detectChanges();
      expect(groupTitles()).toEqual(['Alumnos', 'Asignaciones']);
      expect(el().textContent).toContain('No se pudo buscar en Alumnos');
      expect(el().textContent).not.toContain('No se pudo buscar en Asignaciones');
    });
  });

  describe('keyboard', () => {
    async function withResults() {
      open();
      await type('Ana');
      await vi.advanceTimersByTimeAsync(200);
      http
        .expectOne((r) => r.url === '/api/v1/students')
        .flush({
          data: [
            { id: 's1', name: 'Ana E2E' },
            { id: 's2', name: 'Ana Dos' },
          ],
        });
      http.expectOne((r) => r.url === '/api/v1/courses').flush({ data: [] });
      http.expectOne((r) => r.url === '/api/v1/class-groups').flush({ data: [] });
      fixture.detectChanges();
    }

    it('highlights the first result and moves with the arrows, announcing it through aria-activedescendant', async () => {
      await withResults();
      expect(input().getAttribute('aria-activedescendant')).toBe('command-palette-students-s1');
      press('ArrowDown');
      expect(input().getAttribute('aria-activedescendant')).toBe('command-palette-students-s2');
      press('ArrowDown');
      expect(input().getAttribute('aria-activedescendant')).toBe('command-palette-students-s1');
      press('ArrowUp');
      expect(input().getAttribute('aria-activedescendant')).toBe('command-palette-students-s2');
    });

    it('opens the highlighted result on Enter and closes', async () => {
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      await withResults();
      press('ArrowDown');
      press('Enter');
      expect(navigate).toHaveBeenCalledWith(['/students', 's2']);
      expect(palette.isOpen()).toBe(false);
    });

    it('opens a result on click', async () => {
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      await withResults();
      (el().querySelectorAll('[role="option"]')[1] as HTMLElement).click();
      expect(navigate).toHaveBeenCalledWith(['/students', 's2']);
      expect(palette.isOpen()).toBe(false);
    });

    it('does not act on Enter while an IME composes', async () => {
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      await withResults();
      press('Enter', { isComposing: true });
      expect(navigate).not.toHaveBeenCalled();
      expect(palette.isOpen()).toBe(true);
    });

    it('closes on Escape and puts focus back where it was', () => {
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      trigger.focus();
      open();
      press('Escape');
      fixture.detectChanges();
      expect(palette.isOpen()).toBe(false);
      expect(document.activeElement).toBe(trigger);
      trigger.remove();
    });
  });

  it('labels the field "Buscar" as a combobox over one listbox of groups', () => {
    open();
    expect(input().getAttribute('role')).toBe('combobox');
    expect(input().getAttribute('aria-label')).toBe('Buscar');
    const listbox = el().querySelector('[role="listbox"]') as HTMLElement;
    expect(input().getAttribute('aria-controls')).toBe(listbox.id);
    const group = listbox.querySelector('[role="group"]') as HTMLElement;
    expect(
      el()
        .querySelector('#' + group.getAttribute('aria-labelledby'))
        ?.textContent?.trim(),
    ).toBe('Páginas');
  });
});
