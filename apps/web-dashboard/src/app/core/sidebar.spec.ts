import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CurrentSchool } from './store';
import Auth from '../auth/auth';
import { SchoolCrest, Sidebar } from './sidebar';
import Store from './store';
import { I18n, provideI18n } from './i18n/i18n';

describe('Sidebar', () => {
  let component: Sidebar;
  let fixture: ComponentFixture<Sidebar>;

  beforeEach(async () => {
    const user = signal(null);
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [
        provideI18n(),
        provideRouter([]),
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
            role: computed(() => undefined),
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

    fixture = TestBed.createComponent(Sidebar);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('@FR-LOC-001.2 changes its labels when the language changes', async () => {
    const root = fixture.nativeElement as HTMLElement;
    const i18n = TestBed.inject(I18n);
    expect(root.textContent).toContain('Inicio');

    await i18n.load('en');
    i18n.activate('en');
    fixture.detectChanges();

    expect(root.textContent).toContain('Home');
    expect(root.textContent).toContain('Notifications');
    expect(root.textContent).not.toContain('Inicio');
    expect(root.querySelector('nav')?.getAttribute('aria-label')).toBe('Main menu');
    i18n.activate('es');
  });
});

describe('SchoolCrest (BR-DSG-001.3)', () => {
  it('paints a logo-less monogram with the deep step, never the raw colour', async () => {
    await TestBed.configureTestingModule({ imports: [SchoolCrest] }).compileComponents();
    const fixture = TestBed.createComponent(SchoolCrest);
    fixture.componentRef.setInput('school', { id: '1', name: 'Colegio Norte', primaryColor: '#fde047' });
    fixture.detectChanges();
    const tile = (fixture.nativeElement as HTMLElement).querySelector('span') as HTMLElement;
    expect(tile.style.backgroundColor).not.toBe('rgb(253, 224, 71)');
    expect(tile.style.backgroundColor).toBe('rgb(84, 71, 0)');
    expect(tile.style.color).toBe('rgb(255, 255, 255)');
  });
});

/** The school list follows the signed-in user and keeps the store status fresh (S07 fix). */
describe('Sidebar school selection', () => {
  const user = signal<{ id: string } | null>({ id: 'u1' });
  let http: HttpTestingController;
  let store: Store;
  let fixture: ComponentFixture<Sidebar>;

  // `whenStable` never settles here (the nav polls on timers), so let microtasks and effects run by hand.
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
      TestBed.tick();
    }
  };

  const flushSchools = async (list: Array<{ id: string; name: string; storeStatus?: string }>) => {
    await settle();
    http.expectOne('/api/v1/me/schools').flush(list);
    await settle();
  };

  beforeEach(async () => {
    user.set({ id: 'u1' });
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [
        provideI18n(),
        provideRouter([]),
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
            role: computed(() => undefined),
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
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(Store);
    fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();
  });

  it('picks the first school of the list when none is selected', async () => {
    await flushSchools([
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ]);
    expect(store.currentSchool()?.id).toBe('a');
  });

  it('a new user gets their first school when the previous one is not in their list', async () => {
    await flushSchools([{ id: 'a', name: 'A' }]);
    expect(store.currentSchool()?.id).toBe('a');

    user.set({ id: 'u2' });
    fixture.detectChanges();
    await flushSchools([
      { id: 'x', name: 'X' },
      { id: 'y', name: 'Y' },
    ]);
    expect(store.currentSchool()?.id).toBe('x');
  });

  it('a reload updates the store status and keeps the selection', async () => {
    await flushSchools([
      { id: 'a', name: 'A', storeStatus: 'OFF' },
      { id: 'b', name: 'B', storeStatus: 'OFF' },
    ]);
    store.currentSchool.set({ ...(store.currentSchool() as CurrentSchool), id: 'b', name: 'B' });
    await settle();

    (fixture.componentInstance as unknown as { schools: { reload: () => void } }).schools.reload();
    await flushSchools([
      { id: 'a', name: 'A', storeStatus: 'OFF' },
      { id: 'b', name: 'B', storeStatus: 'OPEN' },
    ]);
    expect(store.currentSchool()?.id).toBe('b');
    expect(store.currentSchool()?.storeStatus).toBe('OPEN');
  });

  it('a user without VIEW_SCHOOLS (a parent) loads the list from /me/schools and sees Tienda when the store is open', async () => {
    await settle();
    http.expectNone('/api/v1/schools');
    http
      .expectOne('/api/v1/me/schools')
      .flush([{ id: 'a', name: 'A', slug: 'norte', logoUrl: null, storeStatus: 'OPEN' }]);
    await settle();
    http.match(() => true);
    expect(store.currentSchool()?.storeStatus).toBe('OPEN');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Tienda');
  });
});
