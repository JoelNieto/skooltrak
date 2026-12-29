import { RecentChannelPost } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { screenText, spanishLeft } from '../testing/screen';
import { noticesEs } from './i18n/notices.es';
import { RecentChannelPosts } from './recent-channel-posts';

const HOUR = 60 * 60 * 1000;
// One fixed base, so posts built with the same default sort the same way on every run.
const NOW = Date.now();
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString();

const post = (id: string, over: Partial<RecentChannelPost> = {}): RecentChannelPost => ({
  id,
  channelId: 'ch-6a',
  channelName: '6.° A',
  body: 'Gira al Biomuseo, viernes 12',
  author: { id: 'u-t', name: 'Ana Pérez' },
  createdAt: ago(2),
  unread: false,
  requiresConfirmation: false,
  confirmed: false,
  confirmedAt: null,
  channelScope: 'CLASS_GROUP',
  courseColor: null,
  courseIcon: null,
  targetName: '6.° A',
  stats: null,
  toAnswer: 0,
  ...over,
});

const URL = '/api/v1/communication/channels/recent';

@Component({
  imports: [RecentChannelPosts],
  template: `<app-recent-channel-posts [studentId]="child()" />`,
})
class ParentHost {
  readonly child = signal<string | null>('st-sofia');
}

@Component({ imports: [RecentChannelPosts], template: `<app-recent-channel-posts />` })
class StudentHost {}

@Component({ imports: [RecentChannelPosts], template: `<app-recent-channel-posts variant="manager" [take]="3" />` })
class AdminHost {}

describe('RecentChannelPosts, member variant (COM-005-S07)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<unknown>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (root: Element = el()) => root.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    fixture.detectChanges();
  }
  async function create(host: typeof ParentHost | typeof StudentHost) {
    fixture = TestBed.createComponent(host as never);
    fixture.detectChanges();
    await settle();
  }
  const query = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');
  const recent = (studentId?: string) =>
    http.expectOne((r) => r.url.startsWith(URL) && query(r.url).get('studentId') === (studentId ?? null) && query(r.url).get('take') === '5');
  async function load(posts: RecentChannelPost[], studentId?: string) {
    recent(studentId).flush(posts);
    await settle();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  it('shows a skeleton while loading', async () => {
    await create(ParentHost);
    expect(el().querySelector('[data-testid="posts-loading"]')).not.toBeNull();
    expect(el().querySelector('section')?.getAttribute('aria-busy')).toBe('true');
    await load([], 'st-sofia');
  });

  it('says there are no recent posts', async () => {
    await create(ParentHost);
    await load([], 'st-sofia');
    expect(text()).toContain('Avisos de la escuela');
    expect(text()).toContain('No hay avisos recientes');
  });

  it('shows the error with "Reintentar", which loads again', async () => {
    await create(ParentHost);
    recent('st-sofia').flush('boom', { status: 500, statusText: 'Server Error' });
    await settle();
    expect(text()).toContain('No pudimos cargar los avisos');
    const retry = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar'));
    retry?.click();
    await settle();
    await load([post('p1')], 'st-sofia');
    expect(text()).toContain('6.° A');
  });

  it('puts the newest post waiting for confirmation first, highlighted @FR-COM-005.19 @BR-COM-005.10', async () => {
    await create(ParentHost);
    await load(
      [
        post('p-new', { channelName: 'Matemáticas 7', createdAt: ago(1), unread: true }),
        post('p-wait', { requiresConfirmation: true, createdAt: ago(5), unread: true }),
        post('p-wait-old', { requiresConfirmation: true, createdAt: ago(30), channelName: 'Vieja' }),
        post('p-done', { requiresConfirmation: true, confirmed: true, confirmedAt: ago(3), createdAt: ago(4) }),
      ],
      'st-sofia',
    );
    const waiting = el().querySelector('[data-testid="waiting-post"]') as HTMLElement;
    expect(waiting).not.toBeNull();
    expect(text(waiting)).toContain('Necesita tu confirmación');
    expect(text(waiting)).toContain('6.° A');
    expect(text(waiting)).toContain('Gira al Biomuseo, viernes 12');
    expect(waiting.querySelector('ui-channel-tile')).not.toBeNull();
    expect(waiting.className).toContain('border-new');
    const actions = [...waiting.querySelectorAll('button, a')].map((n) => n.textContent?.trim());
    expect(actions).toEqual(['Confirmar lectura', 'Abrir el aviso']);
    expect(waiting.querySelector('a')?.getAttribute('href')).toBe('/communication/channels/ch-6a?post=p-wait');
    // The list is the rest, newest first; the waiting post isn't repeated.
    const rows = [...el().querySelectorAll('ul[aria-label="Últimos avisos"] li a')];
    expect(rows.map((a) => a.getAttribute('href'))).toEqual([
      '/communication/channels/ch-6a?post=p-new',
      '/communication/channels/ch-6a?post=p-done',
      '/communication/channels/ch-6a?post=p-wait-old',
    ]);
  });

  it('does not highlight a post waiting for more than 30 days or one already confirmed', async () => {
    await create(ParentHost);
    await load(
      [
        post('p-old', { requiresConfirmation: true, createdAt: ago(31 * 24) }),
        post('p-done', { requiresConfirmation: true, confirmed: true, confirmedAt: ago(1) }),
      ],
      'st-sofia',
    );
    expect(el().querySelector('[data-testid="waiting-post"]')).toBeNull();
    expect(el().querySelectorAll('ul[aria-label="Últimos avisos"] li')).toHaveLength(2);
  });

  it('marks unread posts with a dot and a bolder name, in a two-line preview @FR-COM-005.19', async () => {
    await create(ParentHost);
    await load([post('p1', { unread: true, channelName: 'Nuevo canal', createdAt: ago(1) }), post('p2', { channelName: 'Leído', createdAt: ago(2) })], 'st-sofia');
    const [unread, read] = [...el().querySelectorAll('ul[aria-label="Últimos avisos"] li')];
    expect(unread.querySelector('[data-testid="unread-dot"]')).not.toBeNull();
    expect(unread.querySelector('.font-semibold')?.textContent).toContain('Nuevo canal');
    expect(read.querySelector('[data-testid="unread-dot"]')).toBeNull();
    expect(read.querySelector('.font-medium')?.textContent).toContain('Leído');
    expect(unread.querySelector('.line-clamp-2')).not.toBeNull();
  });

  it('confirms in place: the highlight goes away and the post shows in the list as read @FR-COM-005.19', async () => {
    await create(ParentHost);
    await load([post('p-wait', { requiresConfirmation: true, unread: true }), post('p2', { channelName: 'Otro' })], 'st-sofia');
    const confirm = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Confirmar lectura'));
    confirm?.click();
    const req = http.expectOne('/api/v1/communication/channels/ch-6a/posts/p-wait/confirm');
    expect(req.request.method).toBe('POST');
    req.flush({ confirmedAt: new Date().toISOString() });
    await settle();
    expect(el().querySelector('[data-testid="waiting-post"]')).toBeNull();
    const rows = [...el().querySelectorAll('ul[aria-label="Últimos avisos"] li')];
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.querySelector('[data-testid="unread-dot"]') === null)).toBe(true);
    // Confirming didn't reload the card.
    http.expectNone((r) => r.url.startsWith(URL));
  });

  it('keeps the highlight and shows the error inline when confirming fails', async () => {
    await create(ParentHost);
    await load([post('p-wait', { requiresConfirmation: true })], 'st-sofia');
    const confirm = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Confirmar lectura'));
    confirm?.click();
    http
      .expectOne('/api/v1/communication/channels/ch-6a/posts/p-wait/confirm')
      .flush({ message: 'No se pudo confirmar' }, { status: 500, statusText: 'Server Error' });
    await settle();
    const waiting = el().querySelector('[data-testid="waiting-post"]') as HTMLElement;
    expect(waiting).not.toBeNull();
    expect(waiting.querySelector('[role="alert"]')?.textContent).toContain('No se pudo confirmar');
  });

  it('loads the chosen child and reloads when the switcher changes @BR-COM-005.9', async () => {
    await create(ParentHost);
    await load([post('p-sofia')], 'st-sofia');
    (fixture.componentInstance as ParentHost).child.set('st-mateo');
    fixture.detectChanges();
    await settle();
    await load([post('p-mateo', { channelName: '9.° B' })], 'st-mateo');
    expect(text()).toContain('9.° B');
    expect(text()).not.toContain('6.° A');
  });

  it('reads in English, and says ours when a confirmation gives no reason @FR-LOC-001.7', async () => {
    await Promise.all([import('../core/i18n/en'), import('./i18n/notices.en')]);
    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');
    await create(ParentHost);
    await load([post('p-wait', { requiresConfirmation: true }), post('p2', { unread: true })], 'st-sofia');

    (el().querySelector('[data-testid="waiting-post"] button') as HTMLButtonElement).click();
    http.expectOne('/api/v1/communication/channels/ch-6a/posts/p-wait/confirm').error(new ProgressEvent('error'));
    await settle();

    for (const expected of [
      'School announcements',
      'View all',
      'Needs your confirmation: 6.° A',
      'Confirm that I read it',
      'Open announcement',
      'Latest announcements',
      'Unread',
      'Something went wrong. Try again.',
    ])
      expect(screenText(el())).toContain(expected);
    expect(spanishLeft(screenText(el()), noticesEs)).toEqual([]);
  });

  it('waits for the child before loading anything', async () => {
    fixture = TestBed.createComponent(ParentHost);
    (fixture.componentInstance as ParentHost).child.set(null);
    fixture.detectChanges();
    await settle();
    http.expectNone((r) => r.url.startsWith(URL));
    expect(el().querySelector('[data-testid="posts-loading"]')).not.toBeNull();
  });

  it('reads the caller\'s own channels without a studentId on the student home @FR-COM-005.19', async () => {
    await create(StudentHost);
    await load([post('p1')]);
    expect(text()).toContain('Avisos de la escuela');
    expect(text()).toContain('6.° A');
  });
});

describe('RecentChannelPosts, manager variant (COM-005-S08)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<unknown>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (root: Element = el()) => root.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const rows = () => [...el().querySelectorAll('ul[aria-label="Últimas publicaciones"] li')];

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    fixture.detectChanges();
  }
  async function create() {
    fixture = TestBed.createComponent(AdminHost);
    fixture.detectChanges();
    await settle();
  }
  const request = () => http.expectOne((r) => r.url.startsWith(URL) && new URLSearchParams(r.url.split('?')[1]).get('take') === '3');
  async function load(posts: RecentChannelPost[]) {
    request().flush(posts);
    await settle();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  it('asks for the 3 latest posts and shows the skeleton meanwhile', async () => {
    await create();
    expect(el().querySelector('[data-testid="posts-loading"]')).not.toBeNull();
    expect(text()).toContain('Lo último en canales');
    await load([]);
  });

  it('lists a row per post with tile, channel, author, time, preview and link @FR-COM-005.18', async () => {
    await create();
    await load([
      post('p1', { stats: { audience: 640, read: 512, confirmed: 402 }, requiresConfirmation: true }),
      post('p2', { channelId: 'ch-m7', channelName: 'Matemáticas 7', author: { id: 'u-l', name: 'Luis Pérez' }, stats: { audience: 58, read: 41, confirmed: 0 } }),
    ]);
    expect(rows()).toHaveLength(2);
    const [first, second] = rows();
    expect(first.querySelector('ui-channel-tile')).not.toBeNull();
    expect(text(first)).toContain('6.° A');
    expect(text(first)).toContain('Ana Pérez');
    expect(text(first)).toContain('Gira al Biomuseo, viernes 12');
    expect(first.querySelector('.line-clamp-2')).not.toBeNull();
    expect(first.querySelector('a')?.getAttribute('href')).toBe('/communication/channels/ch-6a?post=p1');
    expect(second.querySelector('a')?.getAttribute('href')).toBe('/communication/channels/ch-m7?post=p2');
    expect(text(second)).toContain('Luis Pérez');
  });

  it('shows the read meter, and the confirmations only when the post asks for them @BR-COM-005.8', async () => {
    await create();
    await load([
      post('p1', { stats: { audience: 640, read: 512, confirmed: 402 }, requiresConfirmation: true }),
      post('p2', { stats: { audience: 58, read: 41, confirmed: 0 } }),
    ]);
    const [first, second] = rows();
    expect(text(first)).toContain('512 de 640 leyeron');
    const meter = first.querySelector('progress') as HTMLProgressElement;
    expect([meter.value, meter.max]).toEqual([512, 640]);
    expect(meter.className).toContain('progress-primary');
    expect(first.querySelector('[data-testid="confirmed"]')?.textContent).toContain('402 confirmaron');
    expect(first.querySelector('[data-testid="confirmed"]')?.className).toContain('text-success');
    expect(text(second)).toContain('41 de 58 leyeron');
    expect(second.querySelector('[data-testid="confirmed"]')).toBeNull();
  });

  it('shows "por responder" in accent only when there are replies waiting @BR-COM-005.10', async () => {
    await create();
    await load([
      post('p1', { stats: { audience: 31, read: 24, confirmed: 18 }, toAnswer: 3 }),
      post('p2', { stats: { audience: 58, read: 41, confirmed: 0 } }),
    ]);
    const [first, second] = rows();
    expect(first.querySelector('[data-testid="to-answer"]')?.textContent).toContain('3 por responder');
    expect(first.querySelector('[data-testid="to-answer"]')?.className).toContain('text-new-text');
    expect(second.querySelector('[data-testid="to-answer"]')).toBeNull();
    expect(text(second)).not.toContain('por responder');
  });

  it('links "Ver canales" to the list', async () => {
    await create();
    await load([post('p1')]);
    const link = [...el().querySelectorAll('a')].find((a) => a.textContent?.includes('Ver canales'));
    expect(link?.getAttribute('href')).toBe('/communication/channels');
  });

  it('says there are no posts yet', async () => {
    await create();
    await load([]);
    expect(text()).toContain('Todavía no hay publicaciones en tus canales');
  });

  it('shows the error with "Reintentar", which loads again', async () => {
    await create();
    request().flush('boom', { status: 500, statusText: 'Server Error' });
    await settle();
    expect(text()).toContain('No pudimos cargar las publicaciones');
    [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar'))?.click();
    await settle();
    await load([post('p1', { stats: { audience: 3, read: 1, confirmed: 0 } })]);
    expect(rows()).toHaveLength(1);
  });
});
