import { AppNotification, AppNotificationList } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { NotificationCenter, notificationDays, notificationTone } from './notification-center';

const at = new Date().toISOString();

function item(id: string, over: Partial<AppNotification> = {}): AppNotification {
  return {
    id,
    type: 'GRADE_PUBLISHED',
    title: 'Nueva calificación',
    message: 'Ana Méndez obtuvo 4.0 en «Ensayo» de Matemática 7.',
    read: false,
    relatedId: null,
    createdAt: at,
    school: { organizationId: 'org-1', name: 'Colegio E2E' },
    student: { id: 'S1', name: 'Ana Méndez' },
    link: '/parent/progress?student=S1&course=C1&tab=grades&org=org-1',
    ...over,
  };
}

const list: AppNotificationList = {
  unread: 2,
  notifications: [
    item('n1'),
    item('n2', {
      type: 'DIRECT_MESSAGE',
      title: 'Mensaje de Tomás Docente',
      message: 'Sobre Ana Méndez: ¿Podemos hablar?',
      link: '/communication/direct/d1?org=org-2',
      school: { organizationId: 'org-2', name: 'Colegio Norte' },
    }),
    item('n3', { read: true, type: 'SOMETHING_ELSE', title: 'Aviso', message: 'Viejo', student: null, school: null, link: null }),
  ],
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** MOB-003-S05: the guardian's Notificaciones (FR-MOB-003.10). */
describe('NotificationCenter (MOB-003-S05)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<NotificationCenter>;
  let chooseOrganization: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.spyOn>;

  async function render(): Promise<HTMLElement> {
    chooseOrganization = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [NotificationCenter],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: MySchools, useValue: { chooseOrganization } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(NotificationCenter);
    await settle();
    http.expectOne('/api/v1/notifications').flush(list);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  const rows = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Notificaciones"] button.row')];

  afterEach(() => http.verify());

  it('@FR-MOB-003.10 lists every school’s notifications with child, school and when, unread first in look', async () => {
    const el = await render();
    const [grade, message, old] = rows(el);
    expect(grade.classList).toContain('unread');
    expect(grade.querySelector('.meta')?.textContent).toMatch(/^Ana Méndez · Colegio E2E · \d+:\d\d\u00a0[ap]\.\u00a0m\.$/);
    expect(grade.getAttribute('aria-label')).toMatch(/^Sin leer\. Nueva calificación\./);
    expect(message.querySelector('.meta')?.textContent).toContain('Colegio Norte');
    expect(old.classList).not.toContain('unread');
    expect(TestBed.inject(NotificationCount).unread()).toBe(2);
  });

  it('@FR-MOB-003.10 opening one marks it read and goes to the course tab in its school', async () => {
    const el = await render();
    rows(el)[0].click();
    await settle();
    http.expectOne((r) => r.method === 'PATCH' && r.url === '/api/v1/notifications/n1/read').flush({ updated: 1 });
    await settle();
    expect(chooseOrganization).toHaveBeenCalledWith('org-1');
    expect(navigate).toHaveBeenCalledWith(['/courses', 'S1', 'C1'], { queryParams: { tab: 'grades' } });
    expect(rows(el)[0].classList).not.toContain('unread');
    expect(TestBed.inject(NotificationCount).unread()).toBe(1);
  });

  it('@FR-MOB-003.10 a message opens its conversation after switching school; one leading nowhere stays', async () => {
    const el = await render();
    rows(el)[1].click();
    await settle();
    http.expectOne('/api/v1/notifications/n2/read').flush({ updated: 1 });
    await settle();
    expect(chooseOrganization).toHaveBeenCalledWith('org-2');
    expect(navigate).toHaveBeenCalledWith(['/messages/direct', 'd1'], { queryParams: undefined });

    navigate.mockClear();
    rows(el)[2].click(); // already read, no link
    await settle();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('@FR-MOB-003.10 marks them all read, and says so when it fails', async () => {
    const el = await render();
    const markAll = () => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Marcar todas'));

    markAll()?.click();
    await settle();
    http.expectOne((r) => r.method === 'PATCH' && r.url === '/api/v1/notifications/read').flush('x', { status: 500, statusText: 'x' });
    await settle();
    expect(el.textContent).toContain('No se pudieron marcar como leídas.');

    markAll()?.click();
    await settle();
    http.expectOne('/api/v1/notifications/read').flush({ updated: 2 });
    await settle();
    expect(rows(el).some((r) => r.classList.contains('unread'))).toBe(false);
    expect(markAll()).toBeUndefined();
    expect(TestBed.inject(NotificationCount).unread()).toBe(0);
  });

  it('@FR-MOB-003.19 groups them under Hoy, Ayer and the date, newest first', () => {
    const now = new Date('2026-12-04T15:00:00');
    const days = notificationDays(
      [
        { createdAt: new Date('2026-12-04T09:00:00').toISOString() },
        { createdAt: new Date('2026-12-04T08:00:00').toISOString() },
        { createdAt: new Date('2026-12-03T18:00:00').toISOString() },
        { createdAt: new Date('2026-11-30T10:00:00').toISOString() },
      ],
      now,
    );
    expect(days.map((d) => [d.label, d.items.length])).toEqual([
      ['Hoy', 2],
      ['Ayer', 1],
      [expect.stringMatching(/^Lunes,? 30 de noviembre$/), 1],
    ]);
  });

  it('@FR-MOB-003.19 gives each kind its tone, and a day heading on screen', async () => {
    expect(['DIRECT_MESSAGE', 'CHANNEL_CONFIRMATION', 'ATTENDANCE_RECORDED', 'GRADE_PUBLISHED', 'OTHER'].map(notificationTone)).toEqual([
      'message',
      'confirm',
      'attendance',
      'grade',
      'other',
    ]);
    const el = await render();
    expect([...el.querySelectorAll('[data-testid="notification-day"]')].map((h) => h.textContent?.trim())).toEqual(['Hoy']);
    expect(rows(el).map((r) => r.querySelector('.icon')?.getAttribute('data-tone'))).toEqual(['grade', 'message', 'other']);
  });

  it('@FR-MOB-003.19 its back button goes to Inicio when there is nothing behind it', async () => {
    const el = await render();
    const navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    el.querySelector<HTMLButtonElement>('[data-testid="notifications-back"]')?.click();
    expect(navigateByUrl).toHaveBeenCalledWith('/home');
  });

  it('says when there is nothing', async () => {
    TestBed.configureTestingModule({
      imports: [NotificationCenter],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: MySchools, useValue: {} }],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NotificationCenter);
    await settle();
    http.expectOne('/api/v1/notifications').flush({ unread: 0, notifications: [] });
    await settle();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Sin notificaciones');
  });
});
