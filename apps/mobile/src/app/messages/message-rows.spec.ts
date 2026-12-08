import { ChannelSummary, DirectConversationSummary } from '@/shared';
import { SchoolChoice } from '../core/my-schools';
import { byDay, byLatest, channelRow, dayLabel, directRow, personInitials, rowCaption, rowSchool, shortWhen, teacherAvatar, threadRuns } from './message-rows';

const school = (id: string, name: string, organizationId: string, childIds: string[] = []): SchoolChoice => ({
  id,
  name,
  shortName: name,
  logoUrl: null,
  primaryColor: null,
  secondaryColor: null,
  tertiaryColor: null,
  organizationId,
  organizationName: `Org ${organizationId}`,
  children: childIds.map((c) => ({ id: c, name: c, classGroup: null })),
});

const north = school('north', 'Colegio Norte', 'org-a', ['nico']);
const south = school('south', 'Academia Sur', 'org-b', ['sofi']);
const southAnnex = school('annex', 'Anexo Sur', 'org-b', ['leo']);

describe('rowSchool (BR-MOB-003.6)', () => {
  it('uses the item’s own school, then the child’s, then the organization’s only school, then the organization', () => {
    expect(rowSchool([north, south], { organizationId: 'org-b', schoolId: 'north' }).name).toBe('Colegio Norte');
    expect(rowSchool([north, south, southAnnex], { organizationId: 'org-b', studentId: 'leo' }).name).toBe('Anexo Sur');
    expect(rowSchool([north, south], { organizationId: 'org-a' }).name).toBe('Colegio Norte');
    expect(rowSchool([north, south, southAnnex], { organizationId: 'org-b' })).toEqual({
      id: null,
      name: 'Org org-b',
      logoUrl: null,
      primaryColor: null,
    });
  });
});

describe('message rows (FR-MOB-003.4)', () => {
  const channel = {
    id: 'c1',
    organizationId: 'org-a',
    schoolId: null,
    name: 'Avisos',
    targetName: 'Organización A',
    unread: 2,
    lastPostAt: '2026-12-01T10:00:00Z',
    lastPostPreview: 'Mañana no hay clases',
    children: [],
  } as ChannelSummary;
  const direct = {
    id: 'd1',
    kind: 'TEACHER',
    organizationId: 'org-b',
    counterpart: { id: 't', name: 'Tomás Docente' },
    subject: null,
    inboxStatus: null,
    category: null,
    school: null,
    student: { id: 'sofi', name: 'Sofi P' },
    lastMessageAt: '2026-12-02T08:00:00Z',
    lastMessagePreview: 'Hola',
    lastFromCounterpart: true,
    unread: 1,
  } as DirectConversationSummary;

  it('maps channels and conversations with their school, and sorts by latest activity', () => {
    const rows = [channelRow(channel, [north, south]), directRow(direct, [north, south])].sort(byLatest);
    expect(rows.map((r) => [r.kind, r.title, r.school.name, r.context, r.unread])).toEqual([
      ['direct', 'Tomás Docente', 'Academia Sur', 'Sobre Sofi P', 1],
      ['channel', 'Avisos', 'Colegio Norte', 'Organización A', 2],
    ]);
    expect(rows[0].link).toEqual(['/messages/direct', 'd1']);
  });

  it('@FR-MOB-003.18 names the children only when the guardian has more than one', () => {
    const group = { ...channel, scope: 'CLASS_GROUP', targetName: '7°A', children: [{ id: 'nico', name: 'Nico P' }, { id: 'sofi', name: 'Sofi P' }] } as ChannelSummary;
    expect(channelRow(group, [north, south]).context).toBe('7°A · Nico P y Sofi P');
    // In name order, whatever order the API sends them in.
    expect(channelRow({ ...group, children: [...(group.children ?? [])].reverse() } as ChannelSummary, [north, south]).context).toBe('7°A · Nico P y Sofi P');
    expect(channelRow({ ...group, children: [{ id: 'nico', name: 'Nico P' }] } as ChannelSummary, [north]).context).toBe('7°A');
  });

  it('@FR-MOB-003.18 adds the school only when the guardian has children at more than one school', () => {
    const row = { context: '7°A · Nico P', school: { id: 'north', name: 'Colegio Norte', logoUrl: null, primaryColor: null } };
    expect(rowCaption(row, 1)).toBe('7°A · Nico P');
    expect(rowCaption(row, 2)).toBe('7°A · Nico P · Colegio Norte');
    expect(rowCaption({ ...row, context: null }, 2)).toBe('Colegio Norte');
  });

  it('@FR-MOB-003.18 shows a teacher with initials, and the school icon without one', () => {
    expect(teacherAvatar('Tomás Docente')).toEqual({ initials: 'TD' });
    expect(teacherAvatar(null)).toEqual({ icon: 'school' });
  });

  it('@FR-PPL-001.12 draws channel avatars from the kind alone, even if a payload carried an image', () => {
    const leaky = { ...channel, image: 'avatars/u/1.png', photoKey: 'profile-photos/students/s/1.jpg' } as unknown as ChannelSummary;
    const row = channelRow(leaky, [north]);
    expect(row.avatar).toEqual({ icon: 'users' });
    expect(row.imageUrl).toBeNull();
    expect(row.student).toBeNull();
    expect(JSON.stringify(row)).not.toContain('avatars/');
  });

  const sofia = { id: 'st1', name: 'Sofía Herrera', group: '6.° A', imageUrl: 'https://cdn.test/sofia.jpg', color: 'hsl(10, 70%, 70%)' };
  const convo = (over: Partial<DirectConversationSummary> = {}) =>
    ({
      id: 'd1',
      organizationId: 'org-a',
      kind: 'TEACHER',
      counterpart: { id: 'u1', name: 'Ana Pérez', imageUrl: 'https://cdn.test/ana.jpg', color: 'hsl(210, 70%, 70%)' },
      student: sofia,
      school: null,
      unread: 0,
      ...over,
    }) as unknown as DirectConversationSummary;

  it('@FR-COM-006.1 a direct row carries the counterpart’s photo and colour, and the student for the corner', () => {
    const row = directRow(convo(), [north]);
    expect(row.imageUrl).toBe('https://cdn.test/ana.jpg');
    expect(row.avatar).toEqual({ initials: 'AP', id: 'u1', color: 'hsl(210, 70%, 70%)' });
    expect(row.student).toEqual({ id: 'st1', name: 'Sofía Herrera', imageUrl: 'https://cdn.test/sofia.jpg', color: 'hsl(10, 70%, 70%)' });
  });

  it('@FR-COM-006.1 @FR-COM-006.2 without a photo, a colour or a student, the row has initials and no corner', () => {
    const row = directRow(convo({ counterpart: { id: 'u1', name: 'Ana Pérez' }, student: null }), [north]);
    expect(row.imageUrl).toBeNull();
    expect(row.avatar).toEqual({ initials: 'AP', id: 'u1', color: null });
    expect(row.student).toBeNull();
  });

  it('@FR-COM-006.3 a school inbox row shows the school’s crest, and no handler data', () => {
    const inbox = convo({
      kind: 'SCHOOL_INBOX',
      counterpart: { id: 'school-staff', name: 'Personal de la escuela', imageUrl: null, color: null },
      school: { id: 'north', name: 'Colegio Norte', logoUrl: 'https://cdn.test/logo.png', primaryColor: '#123456' },
      subject: 'Certificado',
    });
    const row = directRow(inbox, [north]);
    expect(row.avatar).toEqual({ crest: { id: 'north', name: 'Colegio Norte', logoUrl: 'https://cdn.test/logo.png', primaryColor: '#123456' } });
    expect(row.imageUrl).toBeNull();
    expect(row.student).not.toBeNull();
    expect(directRow({ ...inbox, school: null }, [north]).avatar).toEqual({ icon: 'school' });
  });

  it('@FR-COM-006.1 threadRuns marks the first message of each run from the other side, never the caller’s', () => {
    const m = (id: string, mine: boolean) => ({ id, mine });
    const runs = threadRuns([m('a', false), m('b', false), m('c', true), m('d', false), m('e', true), m('f', true)]);
    expect(runs.map((r) => [r.message.id, r.firstOfRun])).toEqual([
      ['a', true],
      ['b', false],
      ['c', false],
      ['d', true],
      ['e', false],
      ['f', false],
    ]);
  });

  it('opens a course channel inside the child’s course, naming the child @BR-MOB-003.6', () => {
    const course = { ...channel, scope: 'COURSE', courseId: 'math', targetName: 'Matemáticas 7', children: [{ id: 'nico', name: 'Nico P' }] } as ChannelSummary;
    const row = channelRow(course, [north, south]);
    expect(row.context).toBe('Matemáticas 7 · Nico P');
    expect(row.link).toEqual(['/courses', 'nico', 'math']);
    expect(row.query).toEqual({ tab: 'channel', channel: 'c1' });
    expect(row.avatar).toEqual({ icon: 'book-open' });
    // Any other channel opens on its own screen.
    expect(channelRow({ ...course, scope: 'CLASS_GROUP' } as ChannelSummary, [north]).link).toEqual(['/messages/channels', 'c1']);
  });

  it('labels a school inbox conversation with its subject and status', () => {
    const row = directRow(
      { ...direct, kind: 'SCHOOL_INBOX', subject: 'Uniformes', inboxStatus: 'IN_PROGRESS', student: null, school: { id: 'south', name: 'Academia Sur', logoUrl: null, primaryColor: null } },
      [north, south],
    );
    expect(row.context).toBe('Uniformes · En atención');
    expect(row.school.name).toBe('Academia Sur');
  });
});

describe('times and days in Mensajes', () => {
  // Thursday, 3 December 2026, 15:00 local time.
  const now = new Date(2026, 11, 3, 15, 0);
  const at = (d: number, m = 11, y = 2026, h = 10, min = 24) => new Date(y, m, d, h, min).toISOString();

  it('shortWhen: the time today, the weekday this week, then the date', () => {
    expect(shortWhen(at(3), now)).toMatch(/^10:24/);
    expect(shortWhen(at(1), now)).toBe('mar');
    expect(shortWhen(at(12, 10), now)).toBe('12 nov');
    expect(shortWhen(at(12, 10, 2025), now)).toBe('12 nov 2025');
  });

  it('dayLabel and byDay: Hoy, Ayer, then the long date, oldest first', () => {
    expect(dayLabel(at(3), now)).toBe('Hoy');
    expect(dayLabel(at(2), now)).toBe('Ayer');
    expect(dayLabel(at(1), now)).toBe('Martes, 1 de diciembre');
    const days = byDay(
      [
        { id: 'a', createdAt: at(2, 11, 2026, 9) },
        { id: 'b', createdAt: at(3, 11, 2026, 8) },
        { id: 'c', createdAt: at(3, 11, 2026, 9) },
      ],
      now,
    );
    expect(days.map((d) => [d.label, d.items.map((i) => i.id)])).toEqual([
      ['Ayer', ['a']],
      ['Hoy', ['b', 'c']],
    ]);
  });

  it('personInitials: two letters, skipping what is not a word', () => {
    expect(personInitials('Tomás Docente')).toBe('TD');
    expect(personInitials('Prof. Diana Castillo Ruiz')).toBe('PD');
    expect(personInitials('Ana')).toBe('A');
  });
});
