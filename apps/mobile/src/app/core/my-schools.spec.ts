import { MyOrganization, schoolRamp } from '@/shared';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { apiInterceptor } from './api.interceptor';
import { flatten, MySchools } from './my-schools';
import { SchoolBranding } from './school-branding';
import { Session } from './session';

const school = (id: string, name: string, primaryColor: string | null = null) => ({
  id,
  name,
  shortName: name,
  logoUrl: null,
  primaryColor,
  secondaryColor: null,
  tertiaryColor: null,
  children: [{ id: `child-${id}`, name: 'Ana Pérez', classGroup: '7°A' }],
});

const twoOrgs: MyOrganization[] = [
  { id: 'org-b', name: 'Org B', active: false, schools: [school('sch-north', 'Colegio Norte', '#0a7d4f')] },
  { id: 'org-a', name: 'Org A', active: true, schools: [school('sch-south', 'Academia Sur')] },
];

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('flatten', () => {
  it('lists schools across organizations, each with its organization', () => {
    expect(flatten(twoOrgs).map((s) => [s.name, s.organizationId])).toEqual([
      ['Academia Sur', 'org-a'],
      ['Colegio Norte', 'org-b'],
    ]);
  });
});

describe('MySchools (MOB-001-S02)', () => {
  let http: HttpTestingController;
  let branding: { apply: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };
  let signedOut: Subject<void>;

  function setup(): MySchools {
    signedOut = new Subject<void>();
    branding = { apply: vi.fn(), clear: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        { provide: Session, useValue: { user: signal({ id: 'parent-1' }), signedOut } },
        { provide: SchoolBranding, useValue: branding },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(MySchools);
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => http.verify());

  it('@FR-MOB-001.6 asks the guardian to choose when there are several schools and no remembered choice', async () => {
    const schools = setup();
    const restoring = schools.restore();
    http.expectOne('/api/v1/me/organizations').flush(twoOrgs);
    await expect(restoring).resolves.toBe(false);
    expect(schools.canSwitch()).toBe(true);
  });

  it('@FR-MOB-001.6 @FR-MOB-001.7 choosing a school activates its organization on the server, then brands the app', async () => {
    const schools = setup();
    const loading = schools.load();
    http.expectOne('/api/v1/me/organizations').flush(twoOrgs);
    await loading;

    const north = schools.schools().find((s) => s.id === 'sch-north');
    if (!north) throw new Error('Colegio Norte is listed');
    const choosing = schools.choose(north);
    const req = http.expectOne('/api/v1/organizations/active');
    expect(req.request.body).toEqual({ organizationId: 'org-b' });
    req.flush(true);
    await choosing;

    expect(schools.active()?.id).toBe('sch-north');
    expect(branding.apply).toHaveBeenCalledWith(north);
    expect(localStorage.getItem('skooltrak.activeSchool.parent-1')).toBe('sch-north');
  });

  it('@FR-MOB-001.6 remembers the last choice', async () => {
    localStorage.setItem('skooltrak.activeSchool.parent-1', 'sch-north');
    const schools = setup();
    const restoring = schools.restore();
    http.expectOne('/api/v1/me/organizations').flush(twoOrgs);
    await flush();
    http.expectOne('/api/v1/organizations/active').flush(true);
    await expect(restoring).resolves.toBe(true);
    expect(schools.active()?.id).toBe('sch-north');
  });

  it('@FR-MOB-001.6 skips the picker for a guardian with one school', async () => {
    const schools = setup();
    const restoring = schools.restore();
    http.expectOne('/api/v1/me/organizations').flush([twoOrgs[1]]);
    await flush();
    http.expectOne('/api/v1/organizations/active').flush(true);
    await expect(restoring).resolves.toBe(true);
    expect(schools.canSwitch()).toBe(false);
  });

  it('keeps the school unchosen when the server refuses its organization', async () => {
    const schools = setup();
    const restoring = schools.restore();
    http.expectOne('/api/v1/me/organizations').flush([twoOrgs[1]]);
    await flush();
    http.expectOne('/api/v1/organizations/active').flush({}, { status: 403, statusText: 'Forbidden' });
    await expect(restoring).resolves.toBe(false);
    expect(schools.active()).toBeNull();
    expect(branding.apply).not.toHaveBeenCalled();
  });

  it('reports a failed load so the picker can offer to retry', async () => {
    const schools = setup();
    const loading = schools.load();
    http.expectOne('/api/v1/me/organizations').flush({}, { status: 500, statusText: 'Error' });
    await loading;
    expect(schools.status()).toBe('error');
  });

  it('forgets the active school and the branding on sign-out', async () => {
    const schools = setup();
    const restoring = schools.restore();
    http.expectOne('/api/v1/me/organizations').flush([twoOrgs[1]]);
    await flush();
    http.expectOne('/api/v1/organizations/active').flush(true);
    await restoring;

    signedOut.next();
    expect(schools.active()).toBeNull();
    expect(schools.schools()).toEqual([]);
    expect(branding.clear).toHaveBeenCalled();
  });
});

describe('SchoolBranding (FR-MOB-001.7)', () => {
  it('applies the school colour and its dark variant, and clears them', () => {
    const branding = TestBed.inject(SchoolBranding);
    const root = document.documentElement;
    const ramp = schoolRamp('#0a7d4f');
    branding.apply({ primaryColor: '#0a7d4f', secondaryColor: null, tertiaryColor: 'not-a-colour' });
    expect(root.hasAttribute('data-school-brand')).toBe(true);
    expect(root.style.getPropertyValue('--app-school-primary')).toBe('#0a7d4f');
    expect(root.style.getPropertyValue('--app-school-primary-dark')).toBe(ramp.actionDark);
    expect(root.style.getPropertyValue('--app-school-primary-dark-content')).toBe(ramp.actionDarkContent);
    expect(root.style.getPropertyValue('--app-school-deep')).toBe(ramp.deep);
    expect(root.style.getPropertyValue('--app-school-deep-content')).toBe('#ffffff');
    expect(root.style.getPropertyValue('--color-accent')).toBe('');

    branding.clear();
    expect(root.hasAttribute('data-school-brand')).toBe(false);
    expect(root.style.getPropertyValue('--app-school-primary')).toBe('');
    expect(root.style.getPropertyValue('--app-school-deep')).toBe('');
  });

  it('moves a pale colour to a readable action step and keeps the stored colour out of the variables', () => {
    const branding = TestBed.inject(SchoolBranding);
    const root = document.documentElement;
    branding.apply({ primaryColor: '#fde047', secondaryColor: '#fde047', tertiaryColor: null });
    expect(root.style.getPropertyValue('--app-school-primary')).toBe(schoolRamp('#fde047').action);
    expect(root.style.getPropertyValue('--app-school-primary')).not.toBe('#fde047');
    expect(root.style.getPropertyValue('--color-secondary')).toBe('#fde047');
    expect(root.style.getPropertyValue('--color-secondary-content')).toBe('#0b1530');
    branding.clear();
  });
});
