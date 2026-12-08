import { avatarColor, AvatarColor, AvatarShape } from '#/ui';
import { CommPerson, DirectConversationSummary, DirectMessage, SCHOOL_STAFF } from '@/shared';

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
export function studentChip(s: Pick<Student, 'name' | 'group'>): string {
  return s.group ? `Sobre ${s.name} · ${s.group}` : `Sobre ${s.name}`;
}

export interface ThreadItem {
  message: DirectMessage;
  /** The first message of a run from the other side: it carries their avatar and name (FR .1). */
  firstOfRun: boolean;
}

/** FR .1: the caller's own messages show no avatar; each run of the other side's messages shows it once, on the first. */
export function threadRuns(messages: readonly DirectMessage[]): ThreadItem[] {
  return messages.map((message, i) => ({ message, firstOfRun: !message.mine && (i === 0 || messages[i - 1].mine) }));
}
