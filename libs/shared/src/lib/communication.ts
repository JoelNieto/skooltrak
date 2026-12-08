/**
 * COM-003 communication contracts, shared by the dashboard API and the web dashboard.
 * There are exactly two ways to communicate: channels (one-to-many) and direct messages
 * (staff ↔ parent). Dates are ISO strings.
 */
import { CourseColorKey } from './course-appearance';
import { plainText } from './message-format';

/** Every channel level. ASSIGNMENT channels are created with their assignment only (BR-COM-003.10). */
export const CHANNEL_SCOPES = ['ORGANIZATION', 'SCHOOL', 'STUDY_PLAN', 'CLASS_GROUP', 'COURSE', 'ASSIGNMENT'] as const;
export type ChannelScopeKey = (typeof CHANNEL_SCOPES)[number];

/** The levels staff may create a channel at (FR-COM-003.1). */
export const CREATABLE_CHANNEL_SCOPES = ['ORGANIZATION', 'SCHOOL', 'STUDY_PLAN', 'CLASS_GROUP', 'COURSE'] as const;
export type CreatableChannelScopeKey = (typeof CREATABLE_CHANNEL_SCOPES)[number];

export const CHANNEL_SCOPE_LABELS: Record<ChannelScopeKey, string> = {
  ORGANIZATION: 'Organización',
  SCHOOL: 'Escuela',
  STUDY_PLAN: 'Plan de estudio',
  CLASS_GROUP: 'Grupo',
  COURSE: 'Curso',
  ASSIGNMENT: 'Asignación',
};

export type ChannelReplyVisibilityKey = 'PUBLIC' | 'PRIVATE';

/** How the caller relates to a channel: they manage it, or they are in its audience. */
export type ChannelRole = 'MANAGER' | 'MEMBER';

export interface CommPerson {
  id: string;
  name: string;
  /**
   * COM-006 BR .1: a signed photo URL the caller may see; null when there is none or they may not
   * (initials). Optional only because channels, the inbox and reports build `CommPerson`s that carry
   * neither field (about 25 producers); direct conversations always set both.
   */
  imageUrl?: string | null;
  /** COM-006 BR .8: the person's `User.color` (an `hsl(…)` string), mapped to an avatar token by the client; null when unset. */
  color?: string | null;
}

export interface ChannelSettings {
  name: string;
  description: string;
  audienceStudents: boolean;
  audienceParents: boolean;
  studentsCanReply: boolean;
  parentsCanReply: boolean;
  replyVisibility: ChannelReplyVisibilityKey;
}

export interface ChannelSummary extends ChannelSettings {
  id: string;
  scope: ChannelScopeKey;
  /** MOB-003 BR .2: lists can span organizations (a guardian's), so each item names its own. */
  organizationId: string;
  /** "6.° A", "Matemáticas 7", the school's name… */
  targetName: string;
  schoolId: string | null;
  /** COM-005 BR .5: the school's name, for the list's meta line when the caller's channels span organizations. Null at organization level. */
  schoolName: string | null;
  studyPlanId: string | null;
  classGroupId: string | null;
  courseId: string | null;
  /** ASSIGNMENT channels: their assignment (FR-COM-003.17). */
  assignmentId: string | null;
  /** ASSIGNMENT channels: the assignment's key, e.g. `MAT7-12` (ACA-003 FR .2). */
  assignmentKey: string | null;
  /** ASSIGNMENT channels: when they close, 3 days after the latest due date (BR-COM-003.11). */
  closesAt: string | null;
  /** Archived, or closed (BR-COM-003.11): readable, no new posts or replies. */
  archived: boolean;
  role: ChannelRole;
  /** Posts the caller hasn't read (always 0 for managers). */
  unread: number;
  /** Managers: replies waiting for a manager's answer (BR-COM-003.12); always 0 for members. */
  toAnswer: number;
  lastPostAt: string | null;
  /** The latest post as plain text (COM-005 BR .2). */
  lastPostPreview: string | null;
  /** COM-005 FR .12: who wrote the latest post, for everyone (`lastPost` is manager-only). Null when none, or the author is gone. */
  lastPostAuthor: CommPerson | null;
  /**
   * COM-005 FR .12: the latest post's author, whether it asks for confirmation and its read figures.
   * Managers only (`null` for members, and for a channel without posts).
   */
  lastPost: ChannelLastPost | null;
  /**
   * COM-005 BR .6: managers: posts of the last 30 days that ask for confirmation and that their whole
   * audience hasn't confirmed, in open channels. Always 0 for members and for closed channels.
   */
  unconfirmedPosts: number;
  /** COM-005 BR .4: who a post reaches now. Managers only (`null` for members). */
  reach: ChannelReach | null;
  /** COM-005 BR .7: `COURSE` and `ASSIGNMENT` channels, the course's colour tag (ACA-001 BR .11); else null. */
  courseColor: CourseColorKey | null;
  /** COM-005 BR .7: `COURSE` and `ASSIGNMENT` channels, the course's icon (a `SUBJECT_ICONS` name); else null. */
  courseIcon: string | null;
  /**
   * MOB-003 BR .6: the caller's children that put them in the audience, as a guardian (empty for
   * staff and students). A course's or assignment's channel opens inside that child's course.
   */
  children: { id: string; name: string }[];
}

/** COM-005 FR .13: a reply waiting for a manager's answer, in *Esperan tu respuesta*. */
export interface ChannelToAnswerItem {
  channelId: string;
  channelName: string;
  /** The post the reply is under. */
  postId: string;
  /** PRIVATE channels: the member whose conversation it is; null for public replies. */
  threadUserId: string | null;
  author: CommPerson | null;
  /** The reply as plain text (COM-005 BR .2). */
  preview: string;
  /** ISO date of the reply. */
  createdAt: string;
}

/** COM-005 FR .13: a post asking for confirmation that its audience hasn't all given, in *Falta confirmar*. */
export interface ChannelUnconfirmedItem {
  channelId: string;
  channelName: string;
  postId: string;
  preview: string;
  confirmed: number;
  audience: number;
  /** ISO date of the post. */
  createdAt: string;
}

/** COM-005 FR .13: what needs a manager's attention across their channels (`GET channels/attention`). */
export interface ChannelAttention {
  /** The oldest waiting replies, oldest first; `total` counts them all (BR-COM-003.12). */
  toAnswer: { total: number; items: ChannelToAnswerItem[] };
  /** Newest first (BR-COM-005.6). */
  unconfirmed: ChannelUnconfirmedItem[];
}

/** Read stats of a post, only for managers (FR-COM-003.9). */
export interface ChannelPostStats {
  audience: number;
  read: number;
  confirmed: number;
}

/** COM-005 FR .12: what the channels list shows of a channel's latest post, for managers. */
export interface ChannelLastPost {
  author: CommPerson | null;
  requiresConfirmation: boolean;
  stats: ChannelPostStats;
}

/**
 * ACA-003 FR .6, .7: an assignment key found in a message, as the reader may see it (BR .10). Only
 * the key when the reader may not see the assignment or it was deleted; never a title or course then.
 * Always sent by the API since ACA-003-S02; optional so older clients and fixtures still compile.
 */
export interface MessageMention {
  /** Upper case, e.g. `MAT7-12`. */
  key: string;
  assignmentId?: string;
  title?: string;
  courseName?: string;
  /** ACA-003-S04: the assignment's course, for readers who may see it. */
  courseId?: string;
  /** ACA-003-S04: for a parent, the child whose assignment page it opens (the conversation's child when they see it). */
  studentId?: string;
}

export interface ChannelPost {
  id: string;
  body: string;
  author: CommPerson | null;
  createdAt: string;
  requiresConfirmation: boolean;
  /** The opening post of an ASSIGNMENT channel, listed first (FR-COM-003.17). */
  pinned: boolean;
  /** The caller's own read / confirmation (members). */
  readAt: string | null;
  confirmedAt: string | null;
  /** Replies the caller can see. */
  replyCount: number;
  stats: ChannelPostStats | null;
  /** COM-005 BR .8: replies under this post waiting for a manager's answer; `0` for members. */
  toAnswer: number;
  /** COM-005 FR .16: member conversations under this post in a `PRIVATE` channel (managers); `0` otherwise. */
  conversations: number;
  mentions?: MessageMention[];
}

export interface ChannelDetail extends ChannelSummary {
  /** Whether the caller may reply (members) — always true for managers of an open channel. */
  canReply: boolean;
  posts: ChannelPost[];
}

/**
 * COM-005 BR .4: accounts a post reaches now. A side is `null` when the channel has no audience of
 * that kind (`audienceStudents` / `audienceParents` off).
 */
export interface ChannelReach {
  students: number | null;
  parents: number | null;
}

/** COM-005 FR .22: one student or parent with an account that a channel reaches. */
export interface ChannelMember {
  userId: string;
  kind: 'STUDENT' | 'PARENT';
  name: string;
  /** Students: their class group's name. */
  group: string | null;
  /** Parents: their children inside the channel's audience. */
  children: { id: string; name: string }[];
}

/** COM-005 FR .22: a side is `null` when the channel doesn't address it (as in `ChannelReach`). */
export interface ChannelMembers {
  channelId: string;
  channelName: string;
  students: ChannelMember[] | null;
  parents: ChannelMember[] | null;
}

/** COM-005 FR .6: "Llega a 31 estudiantes y 54 acudientes"; `null` when neither side has an audience. */
export function reachText(reach: ChannelReach | null | undefined): string | null {
  if (!reach) return null;
  const parts: string[] = [];
  if (reach.students !== null) parts.push(`${reach.students} ${reach.students === 1 ? 'estudiante' : 'estudiantes'}`);
  if (reach.parents !== null) parts.push(`${reach.parents} ${reach.parents === 1 ? 'acudiente' : 'acudientes'}`);
  return parts.length ? `Llega a ${parts.join(' y ')}` : null;
}

export interface ChannelReply {
  id: string;
  body: string;
  author: CommPerson | null;
  /** True when the author manages the channel. */
  fromManager: boolean;
  createdAt: string;
  mentions?: MessageMention[];
}

/** One member's conversation under a post in a PRIVATE channel, or the whole list in a PUBLIC one. */
export interface ChannelReplyThread {
  /** The member whose private conversation this is; null for PUBLIC channels. */
  member: CommPerson | null;
  replies: ChannelReply[];
}

export interface ChannelReceipt {
  user: CommPerson;
  kind: 'STUDENT' | 'PARENT';
  /** Parents: the children who put them in the audience. */
  students: string[];
  readAt: string | null;
  confirmedAt: string | null;
}

export interface ChannelTarget {
  id: string;
  name: string;
  /** School name, for plan / group / course targets. */
  context: string | null;
}

export interface RecentChannelPost {
  id: string;
  channelId: string;
  channelName: string;
  body: string;
  author: CommPerson | null;
  createdAt: string;
  unread: boolean;
  requiresConfirmation: boolean;
  /** Whether the caller has confirmed this post. */
  confirmed: boolean;
  /** COM-005 FR .19: when the caller confirmed it (null when they haven't). */
  confirmedAt: string | null;
  /** COM-005 BR .7: the channel's tile; the course colour and icon only on COURSE and ASSIGNMENT channels. */
  channelScope: ChannelScopeKey;
  courseColor: CourseColorKey | null;
  courseIcon: string | null;
  /** The school, plan, group or course the channel is for. */
  targetName: string;
  /** COM-005 FR .18: read figures, for posts in channels the caller manages (null otherwise). */
  stats: ChannelPostStats | null;
  /** COM-005 BR .8: replies waiting for a manager under this post (managers only; 0 otherwise). */
  toAnswer: number;
}

/** COM-004: a conversation with one teacher or member of staff, or with a school's inbox. */
export type DirectConversationKindKey = 'TEACHER' | 'SCHOOL_INBOX';

/**
 * COM-004 BR .14: how a parent sees every staff member who writes in a school inbox conversation.
 * The handler's real name and id never reach the parent.
 */
export const SCHOOL_STAFF_NAME = 'Personal de la escuela';
export const SCHOOL_STAFF: CommPerson = { id: 'school-staff', name: SCHOOL_STAFF_NAME, imageUrl: null, color: null };

export interface DirectConversationSummary {
  id: string;
  kind: DirectConversationKindKey;
  /** MOB-003 BR .2: a guardian's conversations span organizations, so each names its own. */
  organizationId: string;
  /** The other side of the conversation; `SCHOOL_STAFF` for a parent's inbox conversation. */
  counterpart: CommPerson;
  /** COM-004 SCHOOL_INBOX only. */
  subject: string | null;
  /**
   * COM-004 FR .8, SCHOOL_INBOX only (null otherwise): what the parent sees, *Recibido* (nobody has it
   * yet), *En atención* or *Resuelto*.
   */
  inboxStatus: ParentInboxStatusKey | null;
  /** COM-004 FR .8, SCHOOL_INBOX only: the category's name. */
  category: string | null;
  /** COM-006 FR .3: `logoUrl` and `primaryColor` draw the crest a parent sees for the school inbox. */
  school: { id: string; name: string; logoUrl: string | null; primaryColor: string | null } | null;
  /** COM-006 FR .2: `group` is the student's current class group; the photo follows BR .1 (null without consent). */
  student: { id: string; name: string; group: string | null; imageUrl: string | null; color: string | null } | null;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  /** True when the last message came from the counterpart. */
  lastFromCounterpart: boolean;
  unread: number;
  /**
   * COM-006 BR .5: who the counterpart is to the caller, plain text of at most 80 characters. A parent
   * writing to a teacher: "Consejero/a de {grupo}" first, then the courses the teacher teaches the
   * child; staff: "Acudiente · {escuela}"; a parent's inbox: the category. Null when there is none.
   */
  counterpartLabel: string | null;
}

export interface DirectMessage {
  id: string;
  body: string;
  mine: boolean;
  sender: CommPerson | null;
  createdAt: string;
  /** The other side has read it (only for the caller's own messages). */
  readByCounterpart: boolean;
  mentions?: MessageMention[];
}

export interface DirectConversationDetail extends DirectConversationSummary {
  /** Staff side or parent side. */
  side: 'STAFF' | 'PARENT';
  messages: DirectMessage[];
  /** FR-COM-003.20: the conversation has an open report, so its organization's admins may read it. */
  reported: boolean;
  /**
   * COM-004 BR .11: false once the teacher no longer teaches or counsels the child, or the child is no
   * longer active or linked. A closed conversation stays readable and accepts no messages.
   */
  open: boolean;
  /** COM-004 FR .6: for a parent in a conversation with a teacher, the teacher's *horario de atención*. */
  officeHours: string | null;
  /** COM-006 FR .7: who opened it. A parent's inbox conversation never says which handler (BR .2). */
  startedBy: 'ME' | 'COUNTERPART';
  /** COM-006 FR .7: when the conversation was created (ISO). */
  startedAt: string;
  /** COM-006 FR .7: every message of the conversation, not only the ones in `messages` (capped). */
  messageCount: number;
  /** COM-006 FR .7: for a teacher, the courses they teach the student; `[]` for everyone else. */
  studentCourses: string[];
}

/** COM-004 FR .1: a teacher a parent may write to about one of their children. */
export interface DirectTeacher {
  userId: string;
  name: string;
  /** Names of the child's courses this teacher teaches. */
  courses: string[];
  /** The child's class group when this teacher is its homeroom teacher. */
  homeroomOf: string | null;
  /** COM-004 FR .6: the teacher's *horario de atención*, informational. */
  officeHours: string | null;
  /** COM-006 FR .1: the teacher's photo (a signed URL the family may see), else null: initials show. */
  imageUrl: string | null;
  /** COM-006 BR .8: `User.color`, an `hsl(…)` string the client maps to an avatar token. */
  color: string | null;
}

/** COM-004 FR .5, .6: a teacher's direct-message preferences. */
export interface DirectPreferences {
  /** Off: parents can't start new conversations with the teacher (BR .12). */
  acceptsParentMessages: boolean;
  /** Shown to parents; ≤ 120 characters. */
  officeHours: string | null;
}

/** FR-COM-003.20: a report on a direct conversation, as admins see it. */
export interface DirectReport {
  id: string;
  conversationId: string;
  staff: CommPerson;
  parent: CommPerson;
  student: { id: string; name: string } | null;
  reportedBy: CommPerson;
  reason: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: CommPerson | null;
  resolution: string | null;
}

/** FR-COM-003.20, BR .14: a reported conversation, read-only for admins, with its reports and access log. */
export interface DirectReview {
  conversationId: string;
  staff: CommPerson;
  parent: CommPerson;
  student: { id: string; name: string } | null;
  messages: { id: string; body: string; sender: CommPerson | null; createdAt: string; mentions?: MessageMention[] }[];
  reports: DirectReport[];
  accesses: { admin: CommPerson; accessedAt: string }[];
}

export interface DirectRecipient {
  /** COM-006 FR .10: `imageUrl` follows the student-photo rules (BR .1; null for staff without consent); `color` is always set. */
  student: { id: string; name: string; group: string | null; imageUrl: string | null; color: string | null };
  parents: CommPerson[];
}

/** COM-004 FR .8: the status a parent sees on an inbox conversation. */
export type ParentInboxStatusKey = 'RECEIVED' | 'IN_PROGRESS' | 'RESOLVED';
export const PARENT_INBOX_STATUS_LABELS: Record<ParentInboxStatusKey, string> = {
  RECEIVED: 'Recibido',
  IN_PROGRESS: 'En atención',
  RESOLVED: 'Resuelto',
};

/** COM-004 FR .7: a school whose inbox the parent may write to about a child. */
export interface DirectInboxSchool {
  id: string;
  name: string;
  /** COM-006 FR .3: the school's logo (a signed URL), else null: its initials show. */
  logoUrl: string | null;
  primaryColor: string | null;
  /** COM-004 FR .7, .16: the school's active categories, in order; the parent picks one. */
  categories: { id: string; name: string }[];
}

/** COM-004 FR .16: a category as the school's admins manage it. */
export interface InboxCategory {
  id: string;
  name: string;
  position: number;
  active: boolean;
  /** New conversations in this category go to this handler (BR .13). */
  defaultAssignee: CommPerson | null;
  /** Conversations in it; a category in use can only be deactivated, not deleted. */
  conversations: number;
}

/** COM-004 FR .9, .12: a category for staff to filter by or move a conversation to. */
export interface InboxCategoryOption {
  id: string;
  name: string;
  active: boolean;
}

/** COM-004 FR .9: an inbox conversation as its school's handlers see it. */
export interface InboxConversationSummary {
  id: string;
  school: { id: string; name: string };
  parent: CommPerson;
  student: { id: string; name: string } | null;
  subject: string;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  /** The latest message is from the parent, so the school owes an answer (open ones only, BR .10). */
  awaitingAnswer: boolean;
  /** COM-004 BR .10: messages from others since the caller last opened it; per handler. */
  unread: number;
  /** COM-004 FR .10: the handler following it up; null while *Sin asignar*. Staff only. */
  assignee: CommPerson | null;
  /** COM-004 FR .7: null for conversations started before categories existed. */
  category: { id: string; name: string } | null;
  /** COM-004 FR .12, BR .9. */
  status: 'OPEN' | 'RESOLVED';
  resolvedAt: string | null;
  resolvedBy: CommPerson | null;
}

/** COM-004 FR .9: the handler's list filters. The first three list open conversations only. */
export const INBOX_FILTERS = ['ALL', 'UNASSIGNED', 'MINE', 'RESOLVED'] as const;
export type InboxFilterKey = (typeof INBOX_FILTERS)[number];

/** COM-004 FR .10: one change to an inbox conversation's assignment, shown to staff. */
export interface InboxEvent {
  id: string;
  type: 'ASSIGNED' | 'UNASSIGNED' | 'RESOLVED' | 'REOPENED' | 'CATEGORY_CHANGED';
  /** Who did it; null when it happened automatically. */
  actor: CommPerson | null;
  /** ASSIGNED: the new assignee. UNASSIGNED: the one who was assigned. */
  assignee: CommPerson | null;
  /** CATEGORY_CHANGED: the new category. */
  category: { id: string; name: string } | null;
  createdAt: string;
}

export interface InboxMessage {
  id: string;
  body: string;
  /** The real author, for staff; parents see `SCHOOL_STAFF` instead (BR-COM-004.14). */
  sender: CommPerson | null;
  fromParent: boolean;
  mine: boolean;
  createdAt: string;
  mentions?: MessageMention[];
}

export interface InboxConversationDetail extends InboxConversationSummary {
  messages: InboxMessage[];
  /** COM-004 FR .10, oldest first. */
  history: InboxEvent[];
  /** Unassigned: the caller can *Tomar* it. */
  canTake: boolean;
  /** The caller is its assignee or an admin, so they can assign it to another handler (BR .7). */
  canReassign: boolean;
  /** Open, and the caller is its assignee or an admin (BR .9). */
  canResolve: boolean;
  /** Resolved: any handler of the school can reopen it (FR .12). */
  canReopen: boolean;
  /** Open: any handler can move it to another active category (FR .12). */
  canChangeCategory: boolean;
}

/** COM-004 FR .15: a handler of a school's inbox, or a user who could be one. */
export interface InboxHandler {
  userId: string;
  name: string;
  email: string;
  role: string | null;
  /**
   * COM-004 FR .17: the invitation of someone who hasn't set up their account yet (`null` once they
   * have): sending, sent, or the email failed.
   */
  invitation: 'PENDING' | 'SENT' | 'FAILED' | null;
}

export interface CommunicationUnread {
  channels: number;
  direct: number;
  /**
   * COM-004 FR .13: school inbox conversations needing the caller, those nobody has taken plus the
   * caller's own awaiting an answer. 0 for anyone who handles no inbox.
   */
  inbox: number;
}

export function personName(u: { name?: string | null; firstName?: string | null; lastName?: string | null } | null): string {
  if (!u) return '—';
  return u.name?.trim() || [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || '—';
}

/**
 * A message or post body as one line for lists and notifications: formatting markers removed first
 * (COM-005 BR .2 `plainText`), then whitespace flattened and the text cut to `length`.
 */
export function preview(body: string, length = 120): string {
  const flat = plainText(body).replace(/\s+/g, ' ').trim();
  return flat.length > length ? `${flat.slice(0, length - 1)}…` : flat;
}

/** COM-006 FR .8, .14: what the report form offers (web dialog and phone sheet); the chosen label is what the server stores (Q4). */
export const REPORT_REASONS = ['Lenguaje inapropiado', 'Acoso o amenazas', 'Otro motivo'] as const;
export const OTHER_REASON: (typeof REPORT_REASONS)[number] = 'Otro motivo';
/** BR .6: the free text is at most this long, so the label and the text always fit the API's 1000. */
export const REPORT_TEXT_MAX = 500;

/** BR .6: `reason` is the option's label, followed by `": "` and the text when there is one. */
export function composeReason(label: string, text: string): string {
  const note = text.trim();
  return note ? `${label}: ${note}` : label;
}
