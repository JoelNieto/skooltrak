import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import { SchoolCrest, Sidebar } from './sidebar';

describe('Sidebar', () => {
  let component: Sidebar;
  let fixture: ComponentFixture<Sidebar>;

  beforeEach(async () => {
    const user = signal(null);
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [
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
