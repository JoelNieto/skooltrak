import { ChannelAttention, ChannelSummary } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { CHANNELS_TEXTS, ChannelsT } from './i18n/channels.texts';
import Auth from '../auth/auth';
import Channels from './channels';
import { audienceText, closesText, filterCounts, groupChannels, matchesSearch, metaText, replyRuleText, whenText } from './channels-model';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

const HOUR = 60 * 60 * 1000;
// A fixed midday, which the tests' clock reads too: "an hour ago" is then today whenever the suite runs.
const NOW = new Date(2026, 11, 8, 12, 0).getTime();
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString();
const later = (days: number) => new Date(NOW + days * 24 * HOUR).toISOString();

const ch = (over: Partial<ChannelSummary>): ChannelSummary => ({
  id: 'c',
  scope: 'CLASS_GROUP',
  organizationId: 'org',
  targetName: '6.° A',
  schoolId: 's',
  schoolName: 'Colegio Central',
  studyPlanId: null,
  classGroupId: 'g',
  courseId: null,
  assignmentId: null,
  assignmentKey: null,
  closesAt: null,
  name: 'Canal',
  description: '',
  audienceStudents: true,
  audienceParents: true,
  studentsCanReply: false,
  parentsCanReply: true,
  replyVisibility: 'PRIVATE',
  archived: false,
  role: 'MANAGER',
  unread: 0,
  toAnswer: 0,
  lastPostAt: null,
  lastPostPreview: null,
  lastPostAuthor: null,
  lastPost: null,
  unconfirmedPosts: 0,
  reach: { students: 24, parents: 7 },
  courseColor: null,
  courseIcon: null,
  children: [],
  ...over,
});

/** The teacher of the slice's background: a group, a course, an assignment and an archived group. */
const group = ch({
  id: 'group',
  name: '6.° A',
  toAnswer: 3,
  unconfirmedPosts: 1,
  lastPostAt: ago(1),
  lastPostPreview: 'Gira al Biomuseo el viernes 12',
  lastPostAuthor: { id: 'me', name: 'Ana Pérez' },
  lastPost: { author: { id: 'me', name: 'Ana Pérez' }, requiresConfirmation: true, stats: { audience: 31, read: 24, confirmed: 18 } },
});
const course = ch({
  id: 'course',
  scope: 'COURSE',
  name: 'Matemáticas 7',
  targetName: 'Matemáticas 7',
  courseId: 'c1',
  courseColor: 'INDIGO',
  courseIcon: 'sigma',
  audienceParents: false,
  parentsCanReply: false,
  studentsCanReply: true,
  replyVisibility: 'PUBLIC',
  lastPostAt: ago(30),
  lastPostPreview: 'Repaso del parcial',
  lastPost: { author: { id: 'me', name: 'Ana Pérez' }, requiresConfirmation: false, stats: { audience: 58, read: 41, confirmed: 0 } },
});
const assignment = ch({
  id: 'assignment',
  scope: 'ASSIGNMENT',
  name: 'Guía 4: fracciones',
  targetName: 'Matemáticas 7',
  assignmentKey: 'MAT7-12',
  closesAt: later(7),
  courseColor: 'AMBER',
  courseIcon: 'calculator',
  audienceParents: false,
  parentsCanReply: false,
  studentsCanReply: true,
  replyVisibility: 'PUBLIC',
  toAnswer: 2,
  lastPostAt: ago(20),
  lastPostPreview: 'En el ejercicio 6, ¿se simplifica al final?',
  lastPostAuthor: { id: 'diego', name: 'Diego M.' },
  lastPost: { author: { id: 'diego', name: 'Diego M.' }, requiresConfirmation: false, stats: { audience: 26, read: 20, confirmed: 0 } },
});
const archived = ch({ id: 'archived', name: '6.° A 2025', archived: true, lastPostAt: ago(24 * 90) });
const teacherList = [archived, course, group, assignment];

const ATTENTION = '/api/v1/communication/channels/attention?take=3';
const EMPTY_ATTENTION: ChannelAttention = { toAnswer: { total: 0, items: [] }, unconfirmed: [] };

describe('Channels list (COM-005-S04)', () => {
  let fixture: ComponentFixture<Channels>;
  let http: HttpTestingController;
  const auth = { hasPermission: () => true, isParent: () => false, isStudent: () => false, meId: () => 'me' };

  // Only the date is faked: the timers stay real.
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
  afterEach(() => vi.useRealTimers());

  async function setup(list: ChannelSummary[] | null, user: Partial<typeof auth> = {}) {
    TestBed.configureTestingModule({
      imports: [Channels],
      providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: Auth, useValue: { ...auth, ...user } }],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Channels);
    fixture.detectChanges();
    if (list) await load(list);
    return fixture.nativeElement as HTMLElement;
  }

  /**
   * Flushes the list and, for managers, the attention panel's data (empty unless given; `null` leaves it
   * pending). A pending request keeps the app unstable, so it is flushed before waiting.
   */
  async function load(list: ChannelSummary[], attention: ChannelAttention | null = EMPTY_ATTENTION) {
    http.expectOne('/api/v1/communication/channels').flush(list);
    await tick();
    if (!attention) return;
    http.match(ATTENTION).forEach((r) => r.flush(attention));
    await settle();
  }

  /** One macrotask: enough for a resource to apply what the test backend flushed. */
  async function tick() {
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
  }

  async function settle() {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const headings = (el: HTMLElement) => [...el.querySelectorAll('h2')].map(text);
  const tabs = (el: HTMLElement) => [...el.querySelectorAll('[role=tab]')] as HTMLElement[];
  const rows = (el: HTMLElement) => [...el.querySelectorAll('[aria-label="Lista de canales"] li a')] as HTMLElement[];
  const rowNames = (el: HTMLElement) => rows(el).map((r) => text(r.querySelector('.type-label')));
  const choose = async (el: HTMLElement, name: RegExp) => {
    tabs(el).find((t) => name.test(text(t)))?.click();
    await settle();
  };
  const search = async (q: string) => {
    fixture.componentInstance.query.search.set(q);
    await new Promise((r) => setTimeout(r, 250));
    await settle();
  };

  // COM-005-S05: most tests don't care about the panel; answer what they left pending, empty.
  afterEach(() => {
    http.match(ATTENTION).forEach((r) => r.flush(EMPTY_ATTENTION));
    http.verify();
  });

  describe('as a teacher', () => {
    it('groups channels by level in order and keeps archived ones out @FR-COM-005.10 @BR-COM-005.5', async () => {
      const el = await setup(teacherList);
      expect(headings(el)).toEqual(['Grupos', 'Cursos', 'Preguntas de asignaciones']);
      expect(rowNames(el)).toEqual(['6.° A', 'Matemáticas 7', 'Guía 4: fracciones']);
    });

    it('lists the newest post first inside a group and hides empty groups @FR-COM-005.10', async () => {
      const old = ch({ id: 'old', name: '6.° B', lastPostAt: ago(100) });
      const empty = ch({ id: 'empty', name: '6.° C', lastPostAt: null });
      const el = await setup([empty, old, group]);
      expect(rowNames(el)).toEqual(['6.° A', '6.° B', '6.° C']);
      expect(headings(el)).toEqual(['Grupos']);
    });

    it('shows the filters with their counts, manager filters included @FR-COM-005.11 @BR-COM-005.6', async () => {
      const el = await setup(teacherList);
      expect(tabs(el).map(text)).toEqual(['Todos 3', 'Por responder 2', 'Falta confirmar 1', 'Archivados 1']);
      expect(el.querySelector('[role=tablist]')?.getAttribute('aria-label')).toBe('Filtrar canales');
    });

    it('shows only archived and closed channels under Archivados @FR-COM-005.11 @BR-COM-005.6', async () => {
      const el = await setup(teacherList);
      await choose(el, /Archivados/);
      expect(rowNames(el)).toEqual(['6.° A 2025']);
      expect(text(rows(el)[0])).toContain('Archivado');
      expect(tabs(el)[3].getAttribute('aria-selected')).toBe('true');
    });

    it('filters to what waits for an answer and what is missing a confirmation @BR-COM-005.6', async () => {
      const el = await setup(teacherList);
      await choose(el, /Por responder/);
      expect(rowNames(el)).toEqual(['6.° A', 'Guía 4: fracciones']);
      await choose(el, /Falta confirmar/);
      expect(rowNames(el)).toEqual(['6.° A']);
      expect(text(rows(el)[0])).toContain('1 aviso sin confirmar');
    });

    it('searches names and targets, ignoring case and accents, and a key @FR-COM-005.11', async () => {
      const el = await setup(teacherList);
      await search('mat');
      expect(rowNames(el)).toEqual(['Matemáticas 7', 'Guía 4: fracciones']);
      await search('MATEMATICAS');
      expect(rowNames(el)).toEqual(['Matemáticas 7', 'Guía 4: fracciones']);
      await search('mat7-12');
      expect(rowNames(el)).toEqual(['Guía 4: fracciones']);
    });

    it('says when nothing matches the search, and clears it @FR-COM-005.11', async () => {
      const el = await setup(teacherList);
      await search('zzz');
      expect(text(el.querySelector('lib-empty-state'))).toContain('Ningún canal coincide con «zzz»');
      [...el.querySelectorAll('lib-empty-state button')].find((b) => text(b) === 'Limpiar búsqueda')?.dispatchEvent(new Event('click'));
      await new Promise((r) => setTimeout(r, 20));
      await settle();
      expect(rowNames(el)).toHaveLength(3);
    });

    it("shows a manager's row: tile, meta, last post, meter, waiting and closing date @FR-COM-005.12 @BR-COM-005.7 @BR-COM-005.10", async () => {
      const el = await setup(teacherList);
      const [g, c, a] = rows(el);

      expect(text(g.querySelector('ui-channel-tile'))).toBe('6A');
      expect(text(g.querySelector('.text-\\[13px\\].text-ink-muted:not(time)'))).toBe(
        'Grupo · 6.° A · Estudiantes y acudientes · Responden acudientes, en privado',
      );
      expect(text(g)).toContain('Tú: Gira al Biomuseo el viernes 12');
      expect(text(g)).toContain('Hoy,');
      expect(text(g)).toContain('3 por responder');
      expect(text(g)).toContain('Leído 24 de 31 · Confirmado 18');
      const meter = g.querySelector('progress') as HTMLProgressElement;
      expect([meter.value, meter.max]).toEqual([24, 31]);
      // brand meter for reads, success text for confirmations, accent for what waits
      expect(g.querySelector('.progress-primary')).not.toBeNull();
      expect(g.querySelector('.text-success')?.textContent).toContain('Confirmado 18');
      expect(g.querySelector('.text-new-text')?.textContent).toContain('3 por responder');

      // the last post doesn't ask for confirmation: only the read figure
      expect(text(c)).toContain('Leído 41 de 58');
      expect(text(c)).not.toContain('Confirmado');
      expect(text(c.querySelector('ui-channel-tile'))).toBe('');
      expect(c.querySelector('ui-channel-tile ui-icon')).not.toBeNull();
      expect(text(c)).toContain('Responden estudiantes, en público');

      expect(text(a.querySelector('.font-mono'))).toBe('MAT7-12');
      expect(text(a)).toContain('Diego M.: En el ejercicio 6');
      expect(text(a)).toMatch(/Cierra el \d{1,2} \p{L}+/u);
      expect(a.querySelector('.badge-warning')).not.toBeNull();
      expect(text(a)).not.toContain('sin leer');
    });

    it('opens the channel from its row @FR-COM-005.12', async () => {
      const el = await setup(teacherList);
      expect(rows(el).map((r) => r.getAttribute('href'))).toEqual([
        '/communication/channels/group',
        '/communication/channels/course',
        '/communication/channels/assignment',
      ]);
    });

    it('says "Sin publicaciones todavía" for a channel without posts and no meter @FR-COM-005.12', async () => {
      const el = await setup([ch({ id: 'new', name: '6.° B' })]);
      expect(text(rows(el)[0])).toContain('Sin publicaciones todavía');
      expect(el.querySelector('progress')).toBeNull();
    });

    it('keeps the filter and the search in the URL @FR-COM-005.11', async () => {
      const el = await setup(teacherList);
      const router = TestBed.inject(Router);
      await choose(el, /Archivados/);
      await new Promise((r) => setTimeout(r, 20));
      expect(router.url).toContain('filter=archived');
      await search('2025');
      expect(router.url).toContain('search=2025');
    });
  });

  describe('attention panel @FR-COM-005.13', () => {
    const waiting = (over: Partial<ChannelAttention['toAnswer']['items'][number]> = {}) => ({
      channelId: 'group',
      channelName: '6.° A',
      postId: 'p1',
      threadUserId: 'u-parent',
      author: { id: 'u-parent', name: 'Mamá de Sofía R.' },
      preview: '¿Hay que llevar almuerzo?',
      createdAt: ago(3),
      ...over,
    });
    const attention: ChannelAttention = {
      toAnswer: {
        total: 5,
        items: [
          waiting({ createdAt: ago(30), postId: 'p0', channelId: 'assignment', channelName: 'Guía 4', threadUserId: null }),
          waiting(),
        ],
      },
      unconfirmed: [
        { channelId: 'group', channelName: '6.° A', postId: 'p9', preview: 'Gira al Biomuseo', confirmed: 18, audience: 31, createdAt: ago(72) },
      ],
    };
    const panel = (el: HTMLElement) => el.querySelector('app-channels-attention') as HTMLElement | null;
    const card = (el: HTMLElement, title: string) =>
      [...el.querySelectorAll('app-channels-attention section')].find((s) => text(s.querySelector('h2')) === title) as HTMLElement | undefined;

    it('lists the waiting replies and the posts to confirm beside the list', async () => {
      const el = await setup(null);
      await load(teacherList, attention);
      expect(http.match(ATTENTION)).toHaveLength(0);
      const answers = card(el, 'Esperan tu respuesta') as HTMLElement;
      expect(text(answers)).toContain('6.° A');
      expect(text(answers)).toContain('Mamá de Sofía R. ¿Hay que llevar almuerzo?');
      expect(text(answers)).toContain('hace 3 h');
      const unconfirmed = card(el, 'Falta confirmar') as HTMLElement;
      expect(text(unconfirmed)).toContain('Gira al Biomuseo');
      expect(text(unconfirmed)).toContain('18 de 31');
      expect(text(unconfirmed)).toContain('Quien no confirme recibe un recordatorio por correo a las 24 horas.');
      expect(unconfirmed.querySelector('progress')).not.toBeNull();
    });

    it('shows ages over 24 h in accent text, still in words @BR-COM-005.10', async () => {
      const el = await setup(null);
      await load(teacherList, attention);
      const [old, recent] = [...(card(el, 'Esperan tu respuesta') as HTMLElement).querySelectorAll('time')];
      expect(text(old)).toBe('hace 1 día');
      expect(old.className).toContain('text-new-text');
      expect(text(recent)).toBe('hace 3 h');
      expect(recent.className).not.toContain('text-new-text');
    });

    it('"Ver las N" applies the Por responder filter @FR-COM-005.13', async () => {
      const el = await setup(null);
      await load(teacherList, attention);
      const more = [...(card(el, 'Esperan tu respuesta') as HTMLElement).querySelectorAll('button')].find((b) => text(b) === 'Ver las 5');
      expect(more).toBeDefined();
      more?.click();
      await settle();
      expect(fixture.componentInstance.filter()).toBe('toAnswer');
      expect(rowNames(el)).toEqual(['6.° A', 'Guía 4: fracciones']);
    });

    it('opens the channel at the post: its replies, and the member conversation when there is one', async () => {
      const el = await setup(null);
      await load(teacherList, attention);
      const links = [...el.querySelectorAll('app-channels-attention a')] as HTMLAnchorElement[];
      expect(links.map((a) => a.getAttribute('href'))).toEqual([
        '/communication/channels/assignment?post=p0',
        '/communication/channels/group?post=p1&thread=u-parent',
        '/communication/channels/group?post=p9&view=receipts',
      ]);
    });

    it('hides a card with nothing to show, and the whole panel when both are empty', async () => {
      const el = await setup(null);
      await load(teacherList, { toAnswer: { total: 0, items: [] }, unconfirmed: attention.unconfirmed });
      expect(card(el, 'Esperan tu respuesta')).toBeUndefined();
      expect(card(el, 'Falta confirmar')).toBeDefined();
      fixture.destroy();
      TestBed.resetTestingModule();
      const empty = await setup(null);
      await load(teacherList, EMPTY_ATTENTION);
      expect(text(empty.querySelector('aside'))).toBe('');
      expect(empty.querySelector('aside')).toBeNull();
    });

    it('shows skeleton lines while loading and hides quietly when it fails, without blocking the list', async () => {
      const el = await setup(null);
      await load(teacherList, null);
      expect(panel(el)?.querySelector('[aria-busy=true]')).not.toBeNull();
      http.expectOne(ATTENTION).flush('boom', { status: 500, statusText: 'Server Error' });
      await tick();
      expect(el.querySelector('aside')).toBeNull();
      expect(text(el)).not.toContain('No se pudieron');
      expect(rowNames(el)).toHaveLength(3);
    });

    it('is not asked for, nor shown, to people who manage nothing', async () => {
      const el = await setup(null, { isParent: () => true, hasPermission: () => false });
      await load([ch({ id: 'a', role: 'MEMBER', toAnswer: 0, lastPost: null, reach: null })]);
      expect(http.match(ATTENTION)).toHaveLength(0);
      expect(panel(el)).toBeNull();
    });

    it('asks again when the list reloads', async () => {
      await setup(null);
      await load(teacherList, attention);
      fixture.componentInstance.channels.reload();
      await tick();
      http.expectOne('/api/v1/communication/channels').flush([...teacherList]);
      await tick();
      expect(http.match(ATTENTION)).toHaveLength(1);
    });
  });

  describe('as a family member', () => {
    const member = (over: Partial<ChannelSummary>) => ch({ role: 'MEMBER', toAnswer: 0, lastPost: null, reach: null, unconfirmedPosts: 0, ...over });

    it('has only Todos and Archivados, and "{n} sin leer" on rows with unread posts @FR-COM-005.11 @BR-COM-005.10', async () => {
      const el = await setup(
        [member({ id: 'a', name: '6.° A', unread: 2, lastPostAt: ago(1), lastPostPreview: 'Reunión el martes', lastPostAuthor: { id: 'u-t', name: 'Ana Pérez' } }), member({ id: 'b', name: 'Avisos', scope: 'SCHOOL', targetName: 'Colegio Central' })],
        { isParent: () => true, hasPermission: () => false },
      );
      expect(tabs(el).map(text)).toEqual(['Todos 2', 'Archivados 0']);
      expect(text(rows(el)[0])).toContain('2 sin leer');
      expect(rows(el)[0].querySelector('.badge')?.className).toContain('ui-badge-new');
      expect(text(rows(el)[1])).not.toContain('sin leer');
      // no manager figures, no "Nuevo canal"
      expect(el.querySelector('progress')).toBeNull();
      expect(text(el)).not.toContain('por responder');
      expect(text(el)).not.toContain('Nuevo canal');
      expect(text(rows(el)[0])).toContain('Ana Pérez: Reunión el martes');
    });

    it('ignores a manager filter in the URL @FR-COM-005.11', async () => {
      const el = await setup(null, { isParent: () => true });
      fixture.componentInstance.query.filters.filter.set('toAnswer');
      await load([member({ id: 'a', name: '6.° A' })]);
      expect(tabs(el).map(text)).toEqual(['Todos 1', 'Archivados 0']);
      expect(rowNames(el)).toEqual(['6.° A']);
    });

    it("names the school when the channels span organizations, not otherwise @BR-COM-005.5", async () => {
      const mine = member({ id: 'a', name: '6.° A', organizationId: 'org-1', schoolName: 'Colegio Central' });
      const other = member({ id: 'b', name: '3.° B', organizationId: 'org-2', schoolName: 'Instituto Norte', targetName: '3.° B' });
      const el = await setup([mine, other], { isParent: () => true });
      const row = (name: string) => text(rows(el).find((r) => text(r).includes(name)));
      expect(row('6.° A')).toContain('Grupo · 6.° A · Colegio Central · Estudiantes y acudientes');
      expect(row('3.° B')).toContain('Grupo · 3.° B · Instituto Norte · Estudiantes y acudientes');
    });

    it('does not name the school when all channels are in one organization @BR-COM-005.5', async () => {
      const el = await setup([member({ id: 'a', name: '6.° A' })], { isParent: () => true });
      expect(text(rows(el)[0])).not.toContain('Colegio Central');
    });
  });

  describe('states @FR-COM-005.11', () => {
    it('shows skeleton rows while loading, then the list', async () => {
      const el = await setup(null);
      expect(el.querySelector('[aria-label="Lista de canales"]')?.getAttribute('aria-busy')).toBe('true');
      expect(el.querySelectorAll('[aria-label="Lista de canales"] [uiSkeleton], [aria-label="Lista de canales"] .ui-skeleton').length).toBeGreaterThan(4);
      expect(rows(el)).toHaveLength(0);
      await load(teacherList);
      expect(el.querySelector('[aria-label="Lista de canales"]')?.getAttribute('aria-busy')).toBe('false');
      expect(el.querySelector('.ui-skeleton')).toBeNull();
      expect(rows(el)).toHaveLength(3);
    });

    it('leaves the one main landmark to the app shell', async () => {
      const el = await setup(null);
      await load(teacherList);
      expect(el.querySelector('main')).toBeNull();
    });

    it('shows an error with "Reintentar", which asks again', async () => {
      const el = await setup(null);
      http.expectOne('/api/v1/communication/channels').flush('boom', { status: 500, statusText: 'Server Error' });
      await tick();
      expect(text(el)).toContain('No se pudieron cargar los canales');
      const retry = [...el.querySelectorAll('button')].find((b) => text(b) === 'Reintentar');
      expect(retry).toBeDefined();
      retry?.click();
      await tick();
      http.expectOne('/api/v1/communication/channels').flush(teacherList);
      await tick();
      expect(text(el)).not.toContain('No se pudieron cargar los canales');
      expect(rows(el)).toHaveLength(3);
    });

    it('keeps the existing empty state when there are no channels', async () => {
      const el = await setup([]);
      expect(text(el)).toContain('Aún no hay canales');
      expect(text(el)).toContain('Crea el primero para tu curso o grupo.');
      expect(el.querySelector('[role=tablist]')).toBeNull();
    });

    it('explains each empty filter', async () => {
      const el = await setup([ch({ id: 'a', name: '6.° A' }), archived]);
      await choose(el, /Por responder/);
      expect(text(el.querySelector('lib-empty-state'))).toContain('Nada por responder');
      await choose(el, /Falta confirmar/);
      expect(text(el.querySelector('lib-empty-state'))).toContain('Todo confirmado');
      await choose(el, /Todos/);
      await choose(el, /Archivados/);
      expect(rowNames(el)).toEqual(['6.° A 2025']);
    });

    it('says there are no archived channels when none is', async () => {
      const el = await setup([ch({ id: 'a', name: '6.° A' })]);
      await choose(el, /Archivados/);
      expect(text(el.querySelector('lib-empty-state'))).toContain('No hay canales archivados');
    });
  });
});

describe('channels model', () => {
  let t: ChannelsT;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideI18n()] });
    t = TestBed.inject(I18n).area(CHANNELS_TEXTS);
  });

  it('counts per filter (BR-COM-005.6)', () => {
    expect(filterCounts(teacherList)).toEqual({ all: 3, toAnswer: 2, unconfirmed: 1, archived: 1 });
    // archived channels count nowhere but Archivados, even with replies waiting
    expect(filterCounts([ch({ archived: true, toAnswer: 4, unconfirmedPosts: 2 })])).toEqual({ all: 0, toAnswer: 0, unconfirmed: 0, archived: 1 });
  });

  it('names who is addressed and who may reply (FR-COM-005.12)', () => {
    expect(audienceText(ch({}), t)).toBe('Estudiantes y acudientes');
    expect(audienceText(ch({ audienceStudents: false }), t)).toBe('Acudientes');
    expect(audienceText(ch({ audienceParents: false }), t)).toBe('Estudiantes');
    expect(replyRuleText(ch({ studentsCanReply: true, parentsCanReply: true, replyVisibility: 'PUBLIC' }), t)).toBe('Responden todos, en público');
    expect(replyRuleText(ch({}), t)).toBe('Responden acudientes, en privado');
    expect(replyRuleText(ch({ studentsCanReply: true, parentsCanReply: false, replyVisibility: 'PUBLIC' }), t)).toBe('Responden estudiantes, en público');
    expect(replyRuleText(ch({ parentsCanReply: false }), t)).toBe('Solo avisos');
    // a side outside the audience can't reply, whatever the stored flag says
    expect(replyRuleText(ch({ audienceParents: false, parentsCanReply: true }), t)).toBe('Solo avisos');
  });

  it('builds the meta line, with the school only when asked and not for a school channel', () => {
    expect(metaText(ch({}), false, t)).toBe('Grupo · 6.° A · Estudiantes y acudientes · Responden acudientes, en privado');
    expect(metaText(ch({}), true, t)).toBe('Grupo · 6.° A · Colegio Central · Estudiantes y acudientes · Responden acudientes, en privado');
    expect(metaText(ch({ scope: 'SCHOOL', targetName: 'Colegio Central' }), true, t)).toBe(
      'Escuela · Colegio Central · Estudiantes y acudientes · Responden acudientes, en privado',
    );
  });

  it('matches name, target and key without accents or case', () => {
    expect(matchesSearch(course, 'MATEMATICAS')).toBe(true);
    expect(matchesSearch(assignment, 'mat7')).toBe(true);
    expect(matchesSearch(group, 'mat')).toBe(false);
    expect(matchesSearch(group, '  ')).toBe(true);
  });

  it('groups in the BR-COM-005.5 order', () => {
    const levels = ['ORGANIZATION', 'SCHOOL', 'STUDY_PLAN', 'ASSIGNMENT', 'COURSE', 'CLASS_GROUP'] as const;
    expect(groupChannels(levels.map((scope) => ch({ id: scope, scope })), t).map((g) => g.title)).toEqual([
      'Grupos',
      'Cursos',
      'Preguntas de asignaciones',
      'Planes de estudio',
      'Escuela',
      'Organización',
    ]);
  });

  it('writes times and closing dates', () => {
    const now = new Date(2026, 11, 8, 15, 0);
    expect(whenText(new Date(2026, 11, 8, 9, 10).toISOString(), es, now)).toMatch(/^Hoy, 9:10\u00a0a\.\u00a0m\.$/);
    expect(whenText(new Date(2026, 11, 7, 19, 40).toISOString(), es, now)).toBe('Ayer');
    expect(whenText(new Date(2026, 11, 4, 10, 0).toISOString(), es, now)).toBe('Vie 4 dic');
    expect(whenText(new Date(2026, 10, 1, 10, 0).toISOString(), es, now)).toBe('1 nov');
    expect(whenText(new Date(2025, 10, 1, 10, 0).toISOString(), es, now)).toBe('1 nov 2025');
    expect(whenText(null, es, now)).toBe('');
    expect(closesText(ch({ scope: 'ASSIGNMENT', closesAt: new Date(2026, 11, 15, 12).toISOString() }), es, t)).toBe('Cierra el 15 dic');
    expect(closesText(ch({ scope: 'ASSIGNMENT', closesAt: new Date(2026, 11, 15, 12).toISOString(), archived: true }), es, t)).toBeNull();
    expect(closesText(ch({ scope: 'COURSE' }), es, t)).toBeNull();
  });
});
