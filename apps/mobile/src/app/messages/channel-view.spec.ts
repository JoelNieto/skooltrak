import { ChannelDetail } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { Unread } from '../core/unread';
import { ChannelView } from './channel-view';

const detail = {
  id: 'c1',
  organizationId: 'org-a',
  schoolId: null,
  name: 'Avisos 7°',
  targetName: '7°A',
  archived: false,
  canReply: false,
  posts: [
    {
      id: 'p1',
      body: 'Reunión de padres el jueves',
      author: { id: 't', name: 'Tomás Docente' },
      createdAt: '2026-12-01T10:00:00Z',
      requiresConfirmation: true,
      pinned: false,
      readAt: null,
      confirmedAt: null,
      replyCount: 0,
      stats: null,
    },
  ],
} as unknown as ChannelDetail;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ChannelView (MOB-003-S02)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ChannelView>;
  let refresh: ReturnType<typeof vi.fn>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await flush();
    }
  }

  async function open(): Promise<HTMLElement> {
    refresh = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [ChannelView],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Unread, useValue: { refresh } },
        { provide: MySchools, useValue: { schools: signal([]) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChannelView);
    fixture.componentRef.setInput('id', 'c1');
    await settle();
    http.expectOne('/api/v1/communication/channels/c1').flush(detail);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => http.verify());

  it('@FR-MOB-003.7 marks the channel read on opening, and refreshes the tab count', async () => {
    const el = await open();
    const read = http.expectOne('/api/v1/communication/channels/c1/read');
    expect(read.request.method).toBe('POST');
    read.flush({});
    await settle();
    expect(refresh).toHaveBeenCalled();
    expect(el.textContent).toContain('Reunión de padres el jueves');
  });

  it('still shows the posts when the read mark fails', async () => {
    const el = await open();
    http.expectOne('/api/v1/communication/channels/c1/read').flush({}, { status: 500, statusText: 'Error' });
    await settle();
    expect(el.textContent).toContain('Reunión de padres el jueves');
  });

  it('@FR-MOB-003.5 confirms reading a post that asks for it', async () => {
    const el = await open();
    http.expectOne('/api/v1/communication/channels/c1/read').flush({});
    await settle();

    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Confirmar lectura'))?.click();
    await settle();
    http.expectOne('/api/v1/communication/channels/c1/posts/p1/confirm').flush({});
    await settle();
    expect(el.querySelector('[data-testid="confirmed"]')?.textContent).toContain('Lectura confirmada');
  });

  it('@BR-MOB-003.5 shows a failed confirmation and lets the guardian retry', async () => {
    const el = await open();
    http.expectOne('/api/v1/communication/channels/c1/read').flush({});
    await settle();

    const button = () => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Confirmar lectura'));
    button()?.click();
    await settle();
    http.expectOne('/api/v1/communication/channels/c1/posts/p1/confirm').flush({}, { status: 500, statusText: 'Error' });
    await settle();
    expect(el.textContent).toContain('No se pudo confirmar');
    expect(button()).toBeTruthy();

    button()?.click();
    await settle();
    http.expectOne('/api/v1/communication/channels/c1/posts/p1/confirm').flush({});
    await settle();
    expect(el.querySelector('[data-testid="confirmed"]')).toBeTruthy();
  });
});
