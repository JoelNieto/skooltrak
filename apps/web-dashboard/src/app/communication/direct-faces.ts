import { avatarColor, AvatarColor, AvatarShape } from '#/ui';
import { CommPerson, dayLabel, DirectConversationSummary, DirectMessage, SCHOOL_STAFF, FormatLanguage } from '@/shared';
import type { DirectT } from './i18n/direct.texts';

/** What a `ui-avatar` needs for a person, a student or a school crest (COM-006 FR .1–.3). */
export interface Face {
  name: string;
  src: string | undefined;
  color: AvatarColor;
  shape: AvatarShape;
}

type School = NonNullable<DirectConversationSummary['school']>;
type Student = NonNullable<DirectConversationSummary['student']>;

/** A person: their photo when the server sent one, else initials on their colour (BR .1, .8). */
export function personFace(p: CommPerson): Face {
  return { name: p.name, src: p.imageUrl ?? undefined, color: avatarColor(p.color, p.id), shape: 'circle' };
}

/** FR .3: the school's logo, else its initials on its colour, in a rounded square. */
export function crestFace(school: Pick<School, 'id' | 'name' | 'logoUrl' | 'primaryColor'>): Face {
  return { name: school.name, src: school.logoUrl ?? undefined, color: avatarColor(school.primaryColor, school.id), shape: 'square' };
}

/** FR .2: the student on the corner of a row. */
export function studentFace(s: Pick<Student, 'id' | 'name' | 'imageUrl' | 'color'>): Face {
  return { name: s.name, src: s.imageUrl ?? undefined, color: avatarColor(s.color, s.id), shape: 'circle' };
}

/** BR .2: the server sends a parent's school-inbox staff side as `SCHOOL_STAFF`, shown as the school's crest. */
export function isSchoolStaff(p: CommPerson): boolean {
  return p.id === SCHOOL_STAFF.id;
}

/** FR .1, .3: who the conversation is with: the person, or for the school inbox the school's crest. */
export function counterpartFace(c: Pick<DirectConversationSummary, 'counterpart' | 'school'>): Face {
  return isSchoolStaff(c.counterpart) && c.school ? crestFace(c.school) : personFace(c.counterpart);
}

/** FR .1: a message's sender, the school's crest for the inbox's staff side. */
export function senderFace(sender: CommPerson, school: DirectConversationSummary['school']): Face {
  return isSchoolStaff(sender) && school ? crestFace(school) : personFace(sender);
}

/** The header chip (FR .2): "Sobre Sofía Herrera · 6.° A", without the group when there is none. */
export function studentChip(s: Pick<Student, 'name' | 'group'>, t: DirectT): string {
  return s.group ? t('aboutGroup', { name: s.name, group: s.group }) : t('about', { name: s.name });
}

export interface ThreadItem {
  message: DirectMessage;
  /** The first message of a run from the other side: it carries their avatar and name (FR .1). */
  firstOfRun: boolean;
  /** The last message of a run from the other side: the run's time goes under it. */
  lastOfRun: boolean;
  /** "Hoy", "Ayer" or the date, on the first message of each day (the separator above it); else null. */
  dayLabel: string | null;
}

const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/**
 * FR .1: the caller's own messages show no avatar; each run of the other side's messages shows it once, on
 * the first. A new day starts a new run and carries its separator's label.
 */
export function threadRuns(
  messages: readonly DirectMessage[],
  language: FormatLanguage,
  now: Date = new Date(),
): ThreadItem[] {
  return messages.map((message, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const newDay = !prev || dayKey(prev.createdAt) !== dayKey(message.createdAt);
    const sameRunAs = (other: DirectMessage | undefined, newer: DirectMessage) =>
      !!other && !other.mine && dayKey(other.createdAt) === dayKey(newer.createdAt);
    return {
      message,
      firstOfRun: !message.mine && (newDay || prev.mine),
      lastOfRun: !message.mine && !(next && sameRunAs(next, message)),
      dayLabel: newDay ? dayLabel(message.createdAt, now, language) : null,
    };
  });
}
