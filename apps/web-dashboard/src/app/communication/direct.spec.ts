import { CommPerson, DirectConversationDetail, DirectConversationSummary, SCHOOL_STAFF } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import Auth from '../auth/auth';
import { CommunicationApi } from './communication-api';
import Direct from './direct';

const API = '/api/v1/communication/direct';

const teacher = { id: 'u-t', name: 'Tomás Rivas', imageUrl: 'https://cdn/tomas.png', color: 'hsl(210, 70%, 70%)' };
const parent = { id: 'u-p', name: 'Marta Herrera', imageUrl: null, color: null };
const student = { id: 'st-1', name: 'Sofía Herrera', group: '6.° A', imageUrl: 'https://cdn/sofia.png', color: 'hsl(40, 70%, 70%)' };
const crest = { id: 'S1', name: 'Colegio San Agustín', logoUrl: 'https://cdn/logo.png', primaryColor: '#0000ff' };

const summary = (over: Partial<DirectConversationSummary>): DirectConversationSummary => ({
  id: 'D1',
  kind: 'TEACHER',
  organizationId: 'org-1',
  counterpart: parent,
  subject: null,
  inboxStatus: null,
  category: null,
  school: null,
  student,
  lastMessageAt: '2026-12-01T10:00:00Z',
  lastMessagePreview: 'Hola',
  lastFromCounterpart: true,
  unread: 0,
  ...over,
});
const message = (id: string, mine: boolean, sender: CommPerson = mine ? teacher : parent) => ({
  id,
  body: `mensaje ${id}`,
  mine,
  sender,
  createdAt: '2026-12-01T10:00:00Z',
  readByCounterpart: false,
  mentions: [],
});

/** COM-006-S01 (FR .1–.4): the avatars in the list, the header and the thread. */
describe('Direct avatars', () => {
  let fixture: ComponentFixture<Direct>;
  let http: HttpTestingController;

  async function render(role: 'TEACHER' | 'PARENT', list: DirectConversationSummary[], detail: DirectConversationDetail) {
    await TestBed.configureTestingModule({
      imports: [Direct],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: CommunicationApi,
          useValue: { refreshUnread: vi.fn() },
        },
        { provide: Auth, useValue: { isParent: () => role === 'PARENT', isStudent: () => false, isTeacher: () => role === 'TEACHER', hasPermission: () => false, user: () => ({ userId: 'me' }) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Direct);
    fixture.componentRef.setInput('id', 'D1');
    fixture.detectChanges();
    http.expectOne(API).flush(list);
    http.expectOne(`${API}/D1`).flush(detail);
    // Not `whenStable()`: the page's refresh timer never lets it settle.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const imgs = (el: Element) => [...el.querySelectorAll('ui-avatar img')].map((i) => i.getAttribute('src'));
  const initials = (el: Element) => [...el.querySelectorAll('ui-avatar')].map((a) => a.textContent?.trim());

  // jsdom has no scrollTo; the thread pane scrolls to the newest message.
  beforeAll(() => {
    Element.prototype.scrollTo = vi.fn() as never;
  });
  afterEach(() => TestBed.resetTestingModule());

  it("shows the parent's initials, the student's corner photo and the group chip to the teacher @FR-COM-006.1 @FR-COM-006.2", async () => {
    const c = summary({});
    const el = await render('TEACHER', [c], {
      ...c,
      side: 'STAFF',
      reported: false,
      open: true,
      officeHours: null,
      messages: [message('m1', false), message('m2', false), message('m3', true), message('m4', false)],
    });
    const row = el.querySelector('aside ui-avatar-stack') as HTMLElement;
    const [main, corner] = Array.from(row.querySelectorAll('ui-avatar'));
    expect(main.textContent?.trim()).toBe('MH');
    expect(main.getAttribute('aria-hidden')).toBe('true');
    expect(corner.hasAttribute('corner')).toBe(true);
    expect(corner.querySelector('img')?.getAttribute('src')).toBe('https://cdn/sofia.png');

    expect(el.querySelector('[data-testid=student-chip]')?.textContent?.replace(/\s+/g, ' ').trim()).toContain('Sobre Sofía Herrera · 6.° A');

    // Thread: the avatar and name on the first message of each run of the parent's messages, none on the teacher's.
    const thread = el.querySelector('lib-thread-scroll-pane') as HTMLElement;
    expect(thread.querySelectorAll('ui-avatar')).toHaveLength(2);
    expect([...thread.querySelectorAll('lib-message-bubble')].map((b) => b.querySelector('p.type-caption')?.textContent?.trim() ?? null)).toEqual([
      'Marta Herrera',
      null,
      null,
      'Marta Herrera',
    ]);
  });

  it("draws the counterpart's photo, and falls back to initials when it fails to load @FR-COM-006.1 @FR-COM-006.4", async () => {
    const c = summary({ counterpart: teacher, student: null });
    const el = await render('PARENT', [c], { ...c, side: 'PARENT', reported: false, open: true, officeHours: null, messages: [message('m1', false, teacher)] });
    const header = el.querySelector('header') as HTMLElement;
    expect(imgs(header)).toEqual(['https://cdn/tomas.png']);
    header.querySelector('ui-avatar img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(header.querySelector('ui-avatar img')).toBeNull();
    expect(initials(header)).toEqual(['TR']);
    // No student: no corner avatar and no chip.
    expect(el.querySelector('aside [corner]')).toBeNull();
    expect(el.querySelector('[data-testid=student-chip]')).toBeNull();
  });

  it("shows the school's crest, square, for a parent's inbox conversation, never a person @FR-COM-006.3", async () => {
    const c = summary({ kind: 'SCHOOL_INBOX', counterpart: SCHOOL_STAFF, school: crest, subject: 'Certificado', inboxStatus: 'RECEIVED', category: 'Documentos' });
    const el = await render('PARENT', [c], { ...c, side: 'PARENT', reported: false, open: true, officeHours: null, messages: [message('m1', false, SCHOOL_STAFF)] });
    const rowMain = el.querySelector('aside ui-avatar-stack ui-avatar') as HTMLElement;
    expect(rowMain.classList).toContain('ui-avatar--square');
    expect(rowMain.querySelector('img')?.getAttribute('src')).toBe('https://cdn/logo.png');
    const bubbleAvatar = el.querySelector('lib-thread-scroll-pane ui-avatar') as HTMLElement;
    expect(bubbleAvatar.classList).toContain('ui-avatar--square');
    expect(el.querySelector('header ui-avatar')?.classList).toContain('ui-avatar--square');
  });
});
