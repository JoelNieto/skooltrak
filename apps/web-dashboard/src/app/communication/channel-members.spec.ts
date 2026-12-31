import { ChannelMember, ChannelMembers } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n, provideI18n } from '../core/i18n/i18n';
import { CHANNELS_TEXTS } from './i18n/channels.texts';
import ChannelMembersPage, { matchesMember, memberLine } from './channel-members';

const URL = '/api/v1/communication/channels/CH1/members';

const student = (userId: string, name: string, group = '6.° A'): ChannelMember => ({ userId, kind: 'STUDENT', name, group, children: [] });
const parent = (userId: string, name: string, children: string[]): ChannelMember => ({
  userId,
  kind: 'PARENT',
  name,
  group: null,
  children: children.map((c, i) => ({ id: `${userId}-${i}`, name: c })),
});

const both: ChannelMembers = {
  channelId: 'CH1',
  channelName: '6.° A',
  students: [student('s1', 'Ana Pérez'), student('s2', 'Zoe Castillo')],
  parents: [parent('p1', 'Luis Pérez', ['Ana Pérez']), parent('p2', 'Marta Díaz', ['Zoe Castillo', 'Beto Castillo'])],
};

describe('Channel members page (COM-005-S10)', () => {
  let fixture: ComponentFixture<ChannelMembersPage>;
  let http: HttpTestingController;

  async function setup(data: ChannelMembers | 'error' | null) {
    TestBed.configureTestingModule({ imports: [ChannelMembersPage], providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChannelMembersPage);
    fixture.componentRef.setInput('id', 'CH1');
    fixture.detectChanges();
    if (!data) {
      // A pending request keeps the app unstable: render without waiting.
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }
    if (data === 'error') http.expectOne(URL).flush({}, { status: 500, statusText: 'Error' });
    else http.expectOne(URL).flush(data);
    await tick();
    return fixture.nativeElement as HTMLElement;
  }

  async function tick() {
    await new Promise((r) => setTimeout(r, 0));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const tabs = (el: HTMLElement) => [...el.querySelectorAll('[role=tab]')] as HTMLElement[];
  const names = (el: HTMLElement) => [...el.querySelectorAll('[data-testid=member-name]')].map(text);
  const lines = (el: HTMLElement) => [...el.querySelectorAll('[data-testid=member-line]')].map(text);
  const search = async (q: string) => {
    fixture.componentInstance.query.search.set(q);
    await new Promise((r) => setTimeout(r, 250));
    await tick();
  };

  afterEach(() => http.verify());

  it('shows the reach sentence, the tabs with counts and every member @FR-COM-005.22 @BR-COM-005.4', async () => {
    const el = await setup(both);
    expect(text(el.querySelector('lib-page-header'))).toContain('Llega a 2 estudiantes y 2 acudientes');
    expect(tabs(el).map(text)).toEqual(['Todos 4', 'Estudiantes 2', 'Acudientes 2']);
    expect(names(el)).toEqual(['Ana Pérez', 'Zoe Castillo', 'Luis Pérez', 'Marta Díaz']);
    expect(lines(el)).toEqual([
      'Estudiante · 6.° A',
      'Estudiante · 6.° A',
      'Acudiente de Ana Pérez',
      'Acudiente de Zoe Castillo, Beto Castillo',
    ]);
    expect(el.querySelectorAll('ui-avatar')).toHaveLength(4);
    expect(text(el.querySelector('ui-breadcrumbs, nav[aria-label*=igas]'))).toContain('Canales');
  });

  it('lists one side per tab @FR-COM-005.22', async () => {
    const el = await setup(both);
    tabs(el)[2].click();
    await tick();
    expect(names(el)).toEqual(['Luis Pérez', 'Marta Díaz']);
    expect(tabs(el)[2].getAttribute('aria-selected')).toBe('true');
    tabs(el)[1].click();
    await tick();
    expect(names(el)).toEqual(['Ana Pérez', 'Zoe Castillo']);
  });

  it('has no tab for a side the channel does not address @FR-COM-005.22', async () => {
    const el = await setup({ ...both, parents: null });
    expect(tabs(el).map(text)).toEqual(['Todos 2', 'Estudiantes 2']);
    expect(text(el.querySelector('lib-page-header'))).toContain('Llega a 2 estudiantes');
    expect(text(el.querySelector('lib-page-header'))).not.toContain('acudientes');
    expect(lines(el).every((l) => l.startsWith('Estudiante'))).toBe(true);
  });

  it("searches by name or a child's name, ignoring case and accents @FR-COM-005.22", async () => {
    const el = await setup(both);
    await search('PEREZ');
    expect(names(el)).toEqual(['Ana Pérez', 'Luis Pérez']);
    await search('beto');
    expect(names(el)).toEqual(['Marta Díaz']);
  });

  it('says when nothing matches, and clears the search @FR-COM-005.22', async () => {
    const el = await setup(both);
    await search('zzz');
    expect(text(el.querySelector('lib-empty-state'))).toContain('Ningún miembro coincide con «zzz»');
    [...el.querySelectorAll('lib-empty-state button')].find((b) => text(b) === 'Limpiar búsqueda')?.dispatchEvent(new Event('click'));
    await new Promise((r) => setTimeout(r, 20));
    await tick();
    expect(names(el)).toHaveLength(4);
  });

  it('shows a skeleton while loading', async () => {
    const el = await setup(null);
    expect(el.querySelector('[aria-label="Cargando miembros"]')).not.toBeNull();
    http.expectOne(URL).flush(both);
    await tick();
    expect(el.querySelector('[aria-label="Cargando miembros"]')).toBeNull();
  });

  it('says the channel reaches nobody yet @FR-COM-005.22', async () => {
    const el = await setup({ ...both, students: [], parents: [] });
    expect(text(el.querySelector('lib-empty-state'))).toContain('Este canal no llega a nadie todavía');
    expect(tabs(el)).toHaveLength(0);
  });

  it('shows the error and retries @FR-COM-005.22', async () => {
    const el = await setup('error');
    expect(text(el.querySelector('lib-empty-state'))).toContain('No se pudieron cargar los miembros');
    [...el.querySelectorAll('lib-empty-state button')].find((b) => text(b) === 'Reintentar')?.dispatchEvent(new Event('click'));
    await new Promise((r) => setTimeout(r, 0));
    http.expectOne(URL).flush(both);
    await tick();
    expect(names(el)).toHaveLength(4);
  });

  it('describes members and matches children', () => {
    TestBed.configureTestingModule({ providers: [provideI18n()] });
    const t = TestBed.inject(I18n).area(CHANNELS_TEXTS);
    expect(memberLine(student('s', 'A', '7.° B'), t)).toBe('Estudiante · 7.° B');
    expect(memberLine(parent('p', 'P', ['X', 'Y']), t)).toBe('Acudiente de X, Y');
    expect(matchesMember(parent('p', 'P', ['Álvaro']), 'alvaro')).toBe(true);
    expect(matchesMember(parent('p', 'P', ['Álvaro']), 'zzz')).toBe(false);
  });
});
