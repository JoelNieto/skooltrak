import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import { provideI18n } from './i18n/i18n';
import { CommunicationApi } from '../communication/communication-api';
import { NotificationsBadge } from '../notifications/notifications-badge';
import { NavPages } from './nav-pages';
import { DASHBOARD_ROUTES } from '../dashboard.routes';
import Store, { CurrentSchool } from './store';

/** The *Tienda* item follows the store status held for the school (STO-001-S07 fix). */
describe('NavPages Tienda', () => {
  it('shows Tienda to a parent once the refreshed store status is OPEN', () => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 'p1' }),
            hasPermission: () => false,
            isAdmin: () => false,
            isStudent: () => false,
            isParent: () => true,
            isTeacher: () => false,
          },
        },
        { provide: CommunicationApi, useValue: { unread: { hasValue: () => false, value: () => undefined } } },
        { provide: NotificationsBadge, useValue: { unread: { hasValue: () => false, value: () => 0 } } },
      ],
    });
    const store = TestBed.inject(Store);
    const nav = TestBed.inject(NavPages);
    const labels = () => nav.sections().flatMap((s) => s.items.map((i) => i.label));

    store.currentSchool.set({ id: 's1', name: 'S', slug: 'norte', storeStatus: 'OFF' } as unknown as CurrentSchool);
    expect(labels()).not.toContain('Tienda');

    store.currentSchool.update((c) => (c ? { ...c, storeStatus: 'OPEN' } : c));
    expect(labels()).toContain('Tienda');
  });
});

describe('the student’s menu (LOC-001-S10)', () => {
  it('has Asignaciones, Horario and Asistencia, and no Entregas, in the sidebar and the palette', () => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 's1' }),
            hasPermission: (p: string) => ['VIEW_ASSIGNMENTS', 'SUBMIT_ASSIGNMENTS'].includes(p),
            isAdmin: () => false,
            isStudent: () => true,
            isParent: () => false,
            isTeacher: () => false,
          },
        },
        { provide: CommunicationApi, useValue: { unread: { hasValue: () => false, value: () => undefined } } },
        { provide: NotificationsBadge, useValue: { unread: { hasValue: () => false, value: () => 0 } } },
      ],
    });
    const nav = TestBed.inject(NavPages);
    const menu = nav.sections().flatMap((s) => s.items.map((i) => i.label));
    const palette = nav.pages().map((p) => p.label);

    for (const labels of [menu, palette]) {
      expect(labels).toEqual(expect.arrayContaining(['Asignaciones', 'Horario', 'Asistencia']));
      expect(labels).not.toContain('Entregas');
    }
    expect(nav.pages().map((p) => p.link.join('/'))).not.toContain('//student/assignments');
  });

  it('redirects the old address to the assignments, which keep their own permission check', () => {
    const children = DASHBOARD_ROUTES.flatMap((route) => route.children ?? []);
    const old = children.find((route) => route.path === 'student/assignments');

    expect(old).toEqual({ path: 'student/assignments', redirectTo: 'assignments' });
    expect(children.find((route) => route.path === 'assignments')?.canActivate).toHaveLength(1);
  });
});

describe('Quizzes in the menu (ACA-004)', () => {
  const pagesWith = (permissions: string[]) => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 't1' }),
            hasPermission: (p: string) => permissions.includes(p),
            isAdmin: () => false,
            isStudent: () => false,
            isParent: () => false,
            isTeacher: () => true,
          },
        },
        { provide: CommunicationApi, useValue: { unread: { hasValue: () => false, value: () => undefined } } },
        { provide: NotificationsBadge, useValue: { unread: { hasValue: () => false, value: () => 0 } } },
      ],
    });
    return TestBed.inject(NavPages).pages().map((p) => p.label);
  };

  it('follows Asignaciones for someone who writes quizzes @FR-ACA-004.1', () => {
    const labels = pagesWith(['VIEW_ASSIGNMENTS', 'VIEW_QUIZZES', 'MANAGE_QUIZZES']);
    expect(labels.indexOf('Quizzes')).toBe(labels.indexOf('Asignaciones') + 1);
  });

  it('is not there for someone who may only see them', () => {
    expect(pagesWith(['VIEW_ASSIGNMENTS', 'VIEW_QUIZZES'])).not.toContain('Quizzes');
  });
});

describe('the menu’s Quizzes @FR-ACA-004.8', () => {
  const labels = (role: 'student' | 'parent' | 'teacher', permissions: string[]) => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 'u1' }),
            hasPermission: (p: string) => permissions.includes(p),
            isAdmin: () => false,
            isStudent: () => role === 'student',
            isParent: () => role === 'parent',
            isTeacher: () => role === 'teacher',
          },
        },
        { provide: CommunicationApi, useValue: { unread: { hasValue: () => false, value: () => undefined } } },
        { provide: NotificationsBadge, useValue: { unread: { hasValue: () => false, value: () => 0 } } },
      ],
    });
    return TestBed.inject(NavPages)
      .pages()
      .map((page) => page.label);
  };

  it.each([
    ['student', ['VIEW_QUIZZES'], true],
    ['teacher', ['VIEW_QUIZZES', 'MANAGE_QUIZZES'], true],
    ['parent', ['VIEW_QUIZZES'], false],
    ['student', [], false],
  ] as const)('for a %s with %j: %s', (role, permissions, shown) => {
    expect(labels(role, [...permissions]).includes('Quizzes')).toBe(shown);
  });
});

describe('the teacher’s menu', () => {
  it('has Mi horario and Libro de calificaciones, and no sample Asistencia or Reportes pages', () => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 't1' }),
            hasPermission: (p: string) => ['VIEW_SCHEDULES', 'MANAGE_ATTENDANCE', 'MANAGE_GRADES', 'VIEW_GRADES'].includes(p),
            isAdmin: () => false,
            isStudent: () => false,
            isParent: () => false,
            isTeacher: () => true,
          },
        },
        { provide: CommunicationApi, useValue: { unread: { hasValue: () => false, value: () => undefined } } },
        { provide: NotificationsBadge, useValue: { unread: { hasValue: () => false, value: () => 0 } } },
      ],
    });
    const nav = TestBed.inject(NavPages);
    const teachers = nav.sections().find((s) => s.title === 'Docentes');

    expect(teachers?.items.map((i) => i.label)).toEqual(['Mi horario', 'Libro de calificaciones']);
    const palette = nav.pages();
    expect(palette.map((p) => p.label)).not.toContain('Asistencia');
    expect(palette.map((p) => p.label)).not.toContain('Reportes');
    const links = palette.map((p) => p.link.join('/'));
    expect(links).not.toContain('//teacher/attendance');
    expect(links).not.toContain('//teacher/reports');
  });
});
