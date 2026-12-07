import { MessageMention } from '@/shared';
import { MentionLink } from '@/ui';

/**
 * ACA-003-S04 (FR .7): where a mention's chip goes in the guardian's app, the child's assignment page
 * (MOB-003-S08). The API says which child for this reader; a mention without the details to build that
 * path (no access, an older cached response) is `null`, which `lib-message-text` leaves as plain text.
 */
export const mentionLink: MentionLink = (m: MessageMention) =>
  m.assignmentId && m.courseId && m.studentId ? ['/courses', m.studentId, m.courseId, 'assignments', m.assignmentId] : null;
