import { DirectInboxSchool, DirectTeacher, ParentChildrenResponse } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Connectivity } from '../core/connectivity';
import { Session } from '../core/session';
import { NewMessageSheet } from './new-message-sheet';

// jsdom has no modal <dialog>: a small stand-in with the same open / close / close-event contract.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
});

const children: ParentChildrenResponse = {
  firstName: 'Paula',
  defaultStudentId: 'ana',
  children: [
    { studentId: 'ana', name: 'Ana E2E', organizationId: 'org-1', classGroup: { id: 'g', name: '7°A' }, school: { id: 'sch-1', name: 'Colegio E2E' }, alertCount: 0 },
    { studentId: 'beto', name: 'Beto E2E', organizationId: 'org-1', classGroup: { id: 'g2', name: '5°B' }, school: { id: 'sch-1', name: 'Colegio E2E' }, alertCount: 0 },
  ],
};
const teachers: DirectTeacher[] = [
  { userId: 'tomas', name: 'Tomás Docente', courses: ['Matemáticas 7°'], homeroomOf: '7°A', officeHours: 'Martes 2:00 p. m.' },
  { userId: 'olga', name: 'Olga Docente', courses: ['Ciencias 7°'], homeroomOf: null, officeHours: null },
];
const schools: DirectInboxSchool[] = [{ id: 'sch-1', name: 'Colegio E2E', categories: [{ id: 'k', name: 'Documentos' }] }];

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

@Component({
  imports: [NewMessageSheet],
  template: `<mob-new-message-sheet [(open)]="open" [forChild]="forChild()" [toTeacher]="toTeacher()" />`,
})
class Host {
  open = signal(false);
  forChild = signal<string | undefined>(undefined);
  toTeacher = signal<string | undefined>(undefined);
}

/** MOB-005-S03: *Escribir*'s sheet loads the children and each child's recipients, and hands over to the composer. */
describe('NewMessageSheet (FR-MOB-005.10 to .16)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Host>;
  let el: HTMLElement;
  let navigate: ReturnType<typeof vi.spyOn>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await flush();
    }
  }
  const teachersFor = (id: string) =>
    http.expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.params.get('studentId') === id);
  const schoolsFor = (id: string) =>
    http.expectOne((r) => r.url === '/api/v1/communication/direct/schools' && r.params.get('studentId') === id);

  function create(configure?: (host: Host) => void): void {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Session, useValue: { user: signal({ id: 'paula' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(Host);
    configure?.(fixture.componentInstance);
    el = fixture.nativeElement as HTMLElement;
  }

  /** Opens the sheet and answers the children and the first child's lists. */
  async function open(firstChild = 'ana', inbox: DirectInboxSchool[] = schools): Promise<void> {
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor(firstChild).flush(teachers);
    schoolsFor(firstChild).flush(inbox);
    await settle();
  }

  const rows = () => [...el.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
  const pill = (name: string) => [...el.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((b) => b.textContent?.includes(name));
  const confirm = () => el.querySelector<HTMLButtonElement>('[data-testid="recipient-confirm"]') as HTMLButtonElement;

  beforeEach(() => localStorage.clear());
  afterEach(() => http.verify());

  it('@FR-MOB-005.10 requests nothing until it opens, then loads the children and the first child’s recipients', async () => {
    create();
    await settle();
    http.expectNone('/api/v1/home/parent/children');
    await open();
    expect(el.querySelector('h2')?.textContent).toContain('Nuevo mensaje');
    expect(pill('Ana')?.getAttribute('aria-pressed')).toBe('true');
    expect(rows().map((r) => r.textContent)).toEqual([
      expect.stringContaining('Tomás Docente'),
      expect.stringContaining('Olga Docente'),
      expect.stringContaining('Personal de la escuela · Colegio E2E'),
    ]);
  });

  it('@FR-MOB-005.11 starts on Inicio’s remembered child, else the default', async () => {
    localStorage.setItem('skooltrak.home.selection.paula', 'beto');
    create();
    await open('beto');
    expect(pill('Beto')?.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('[data-testid="recipient-child-detail"]')?.textContent).toContain('5°B');
  });

  it('@FR-MOB-005.11 Inicio’s "Todos" falls back to the default child', async () => {
    localStorage.setItem('skooltrak.home.selection.paula', 'all');
    create();
    await open('ana');
    expect(pill('Ana')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('@FR-MOB-005.10 from the teacher card, opens on that child with that teacher chosen', async () => {
    localStorage.setItem('skooltrak.home.selection.paula', 'ana');
    create((h) => {
      h.forChild.set('beto');
      h.toTeacher.set('olga');
    });
    await open('beto');
    expect(pill('Beto')?.getAttribute('aria-pressed')).toBe('true');
    expect(rows().find((r) => r.getAttribute('aria-checked') === 'true')?.textContent).toContain('Olga Docente');
    expect(confirm().textContent?.trim()).toBe('Escribir a Olga Docente');
    confirm().click();
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/messages/new'], { queryParams: { forChild: 'beto', toTeacher: 'olga' } });
  });

  it('@FR-MOB-005.11 another child loads their recipients once and clears the choice; going back reuses them', async () => {
    create();
    await open();
    rows()[0].click();
    await settle();
    pill('Beto')?.click();
    await settle();
    expect(el.querySelector('[role="status"][aria-busy="true"]')).not.toBeNull();
    teachersFor('beto').flush([teachers[1]]);
    schoolsFor('beto').flush([]);
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Olga Docente');
    expect(confirm().disabled).toBe(true);

    pill('Ana')?.click();
    await settle();
    http.expectNone((r) => r.url.includes('/direct/teachers'));
    expect(rows()).toHaveLength(3);
  });

  it('@FR-MOB-005.12 offers the school only when its inbox has a handler', async () => {
    create();
    await open('ana', []);
    expect(rows().map((r) => r.textContent?.includes('Personal de la escuela'))).toEqual([false, false]);
  });

  it('@FR-MOB-005.15 confirming the school opens the composer on it', async () => {
    create();
    await open();
    rows()[2].click();
    await settle();
    expect(confirm().textContent?.trim()).toBe('Escribir a la escuela');
    confirm().click();
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/messages/new'], { queryParams: { forChild: 'ana', toSchool: 'sch-1' } });
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('@FR-MOB-005.15 closing without confirming goes nowhere', async () => {
    create();
    await open();
    rows()[0].click();
    await settle();
    (el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await settle();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opening it again loads afresh', async () => {
    create();
    await open();
    fixture.componentInstance.open.set(false);
    await settle();
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor('ana').flush([teachers[0]]);
    schoolsFor('ana').flush([]);
    await settle();
    expect(rows()).toHaveLength(1);
  });

  it('@FR-MOB-005.16 opening it again offline keeps what was loaded', async () => {
    create();
    await open();
    fixture.componentInstance.open.set(false);
    await settle();
    TestBed.inject(Connectivity).markOffline();
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').error(new ProgressEvent('error'));
    await settle();
    schoolsFor('ana').error(new ProgressEvent('error'));
    teachersFor('ana').error(new ProgressEvent('error'));
    await settle();
    expect(el.textContent).not.toContain('No se pudieron cargar los destinatarios.');
    expect(rows()).toHaveLength(3);
    expect(el.querySelector('[data-testid="recipient-offline"]')).not.toBeNull();
  });

  it('@FR-MOB-005.16 opening it again online shows what was loaded while it refreshes', async () => {
    create();
    await open();
    fixture.componentInstance.open.set(false);
    await settle();
    fixture.componentInstance.open.set(true);
    await settle();
    expect(rows()).toHaveLength(3);
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor('ana').flush(teachers);
    schoolsFor('ana').flush(schools);
    await settle();
    expect(rows()).toHaveLength(3);
  });

  it('@FR-MOB-005.16 offline it opens from what was saved, with the button off and the reason', async () => {
    create();
    TestBed.inject(Connectivity).markOffline();
    await open();
    rows()[0].click();
    await settle();
    expect(confirm().disabled).toBe(true);
    expect(el.querySelector('[data-testid="recipient-offline"]')?.textContent).toContain(
      'Sin conexión: podrás hacerlo cuando vuelvas a tener señal.',
    );
  });

  it('says so and retries when the teachers do not load', async () => {
    create();
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    schoolsFor('ana').flush([]);
    teachersFor('ana').flush({}, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(el.textContent).toContain('No se pudieron cargar los destinatarios.');
    const retry = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement;
    retry.click();
    await settle();
    teachersFor('ana').flush(teachers);
    schoolsFor('ana').flush(schools);
    await settle();
    expect(rows()).toHaveLength(3);
  });

  it('says so and retries when the children do not load', async () => {
    create();
    fixture.componentInstance.open.set(true);
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush({}, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(el.textContent).toContain('No se pudieron cargar los destinatarios.');
    ([...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement).click();
    await settle();
    http.expectOne('/api/v1/home/parent/children').flush(children);
    await settle();
    teachersFor('ana').flush(teachers);
    schoolsFor('ana').flush(schools);
    await settle();
    expect(rows()).toHaveLength(3);
  });
});
