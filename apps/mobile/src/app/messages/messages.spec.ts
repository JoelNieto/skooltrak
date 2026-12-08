import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Messages } from './messages';

// jsdom has no modal <dialog>: a small stand-in with the same open / close contract.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** MOB-005-S03, FR-MOB-005.10: *Escribir* in Mensajes opens the recipient sheet. */
describe('Messages: Escribir (FR-MOB-005.10)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Messages>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await flush();
    }
  }

  async function render(inputs: Record<string, string> = {}, lists: { channels?: unknown[]; direct?: unknown[] } = {}): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [Messages],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(Messages);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await settle();
    http.expectOne('/api/v1/communication/channels').flush(lists.channels ?? []);
    http.expectOne('/api/v1/communication/direct').flush(lists.direct ?? []);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  const dialog = (el: HTMLElement) => el.querySelector('mob-new-message-sheet dialog');

  afterEach(() => {
    http.match(() => true);
  });

  it('is a button that opens the sheet "Nuevo mensaje", and nothing is requested before', async () => {
    const el = await render();
    const write = el.querySelector<HTMLButtonElement>('[data-testid="write"]');
    expect(write?.tagName).toBe('BUTTON');
    expect(write?.textContent).toContain('Escribir');
    expect(dialog(el)?.hasAttribute('open')).toBe(false);
    http.expectNone('/api/v1/home/parent/children');

    write?.click();
    await settle();
    expect(dialog(el)?.hasAttribute('open')).toBe(true);
    expect(el.querySelector('mob-new-message-sheet h2')?.textContent).toContain('Nuevo mensaje');
    http.expectOne('/api/v1/home/parent/children');
  });

  it('@BR-COM-006.7 the retired /messages/new address (?escribir=1) opens the sheet and clears the query', async () => {
    const el = await render({ escribir: '1' });
    expect(dialog(el)?.hasAttribute('open')).toBe(true);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([], {
      queryParams: { escribir: null, forChild: null, toTeacher: null, about: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('@BR-COM-006.7 the child, the teacher and the note it carried start the sheet, even once the address is cleaned', async () => {
    const el = await render({ escribir: '1', forChild: 'beto', toTeacher: 'olga', about: 'Maqueta' });
    expect(dialog(el)?.hasAttribute('open')).toBe(true);
    const student = (studentId: string, name: string) => ({
      studentId,
      name,
      organizationId: 'org-1',
      classGroup: { id: 'g', name: '7°A' },
      school: { id: 'sch-1', name: 'Colegio E2E' },
      alertCount: 0,
    });
    http
      .expectOne('/api/v1/home/parent/children')
      .flush({
        firstName: 'Paula',
        defaultStudentId: 'ana',
        children: [student('ana', 'Ana E2E'), student('beto', 'Beto E2E')],
      });
    await settle();
    http
      .expectOne((r) => r.url === '/api/v1/communication/direct/teachers' && r.params.get('studentId') === 'beto')
      .flush([
        {
          userId: 'olga',
          name: 'Olga Docente',
          courses: ['Ciencias 7°'],
          homeroomOf: null,
          officeHours: null,
          imageUrl: null,
          color: null,
        },
      ]);
    http.expectOne((r) => r.url === '/api/v1/communication/direct/schools').flush([]);
    await settle();
    // Straight to the write step on Olga, with the note started, and no look at the conversations.
    expect(el.querySelector('[data-testid="recipient-para-name"]')?.textContent?.trim()).toBe('Olga Docente');
    expect(el.querySelector<HTMLTextAreaElement>('[name="body"]')?.value).toBe('Sobre la tarea «Maqueta»: ');
  });

  it('@FR-COM-006.1 @FR-COM-006.2 @FR-COM-006.12 a direct row shows the photo and the student on its corner; a channel row keeps its tile', async () => {
    const el = await render(
      {},
      {
        channels: [
          { id: 'c1', name: 'Anuncios', scope: 'SCHOOL', organizationId: 'org-a', schoolId: null, courseId: null, targetName: 'Todo el colegio', unread: 0, lastPostAt: '2026-12-01T09:00:00Z', lastPostPreview: 'Hola', children: [] },
        ],
        direct: [
          {
            id: 'd1',
            kind: 'TEACHER',
            organizationId: 'org-a',
            counterpart: { id: 't', name: 'Tomás Docente', imageUrl: 'https://cdn.test/tomas.jpg', color: 'hsl(210, 70%, 70%)' },
            subject: null,
            inboxStatus: null,
            category: null,
            school: null,
            student: { id: 'st1', name: 'Sofía Herrera', group: '6.° A', imageUrl: 'https://cdn.test/sofia.jpg', color: null },
            lastMessageAt: '2026-12-01T10:00:00Z',
            lastMessagePreview: 'Buenos días',
            lastFromCounterpart: true,
            unread: 1,
          },
        ],
      },
    );
    const direct = el.querySelector('a[data-kind="direct"] mob-row-avatar') as HTMLElement;
    expect(direct.querySelector('.face img')?.getAttribute('src')).toBe('https://cdn.test/tomas.jpg');
    expect(direct.querySelector('ui-avatar.corner img')?.getAttribute('src')).toBe('https://cdn.test/sofia.jpg');
    const channel = el.querySelector('a[data-kind="channel"] mob-row-avatar') as HTMLElement;
    expect(channel.classList.contains('channel')).toBe(true);
    expect(channel.querySelector('img')).toBeNull();
    expect(channel.querySelector('ui-avatar')).toBeNull();
  });
});
