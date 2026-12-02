import { ChannelSummary, DirectConversationSummary } from '@/shared';
import { SchoolChoice } from '../core/my-schools';
import { byLatest, channelRow, directRow, rowSchool } from './message-rows';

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

  it('labels a school inbox conversation with its subject and status', () => {
    const row = directRow(
      { ...direct, kind: 'SCHOOL_INBOX', subject: 'Uniformes', inboxStatus: 'IN_PROGRESS', student: null, school: { id: 'south', name: 'Academia Sur' } },
      [north, south],
    );
    expect(row.context).toBe('Uniformes · En atención');
    expect(row.school.name).toBe('Academia Sur');
  });
});
