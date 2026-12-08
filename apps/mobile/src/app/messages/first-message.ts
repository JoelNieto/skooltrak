import { DirectConversationDetail, DirectConversationSummary } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { catchError, firstValueFrom, of } from 'rxjs';

/** The first message of a conversation, as the guardian typed it (BR-COM-006.7). */
export interface FirstMessage {
  body: string;
  /** The school's inbox only: its category and subject (COM-004 FR .7, .16). */
  categoryId: string;
  subject: string;
}

/**
 * COM-004 BR .12 and FR .7: a message can go once it has text; the school's inbox also needs a category
 * and a subject of 3 to 120 characters.
 */
export function canSendFirst(kind: 'teacher' | 'school', m: FirstMessage): boolean {
  if (!m.body.trim()) return false;
  if (kind === 'teacher') return true;
  const subject = m.subject.trim();
  return !!m.categoryId && subject.length >= 3 && subject.length <= 120;
}

/**
 * COM-004 FR .2, BR .1-.3: a conversation with this teacher about this child is reopened, not duplicated.
 * Its id, or null when there is none (or when the list can't be read: the first send will say).
 */
export async function existingTeacherConversation(
  http: HttpClient,
  teacherUserId: string,
  studentId: string,
): Promise<string | null> {
  const list = await firstValueFrom(
    http
      .get<DirectConversationSummary[]>('/api/v1/communication/direct')
      .pipe(catchError(() => of([] as DirectConversationSummary[]))),
  );
  return (
    list.find((c) => c.kind === 'TEACHER' && c.counterpart.id === teacherUserId && c.student?.id === studentId)?.id ??
    null
  );
}

/** Starts the conversation with its first message: to a teacher, or to the school's inbox. Resolves its id. */
export async function sendFirstMessage(
  http: HttpClient,
  to: { kind: 'teacher'; teacherUserId: string } | { kind: 'school' },
  studentId: string,
  m: FirstMessage,
): Promise<string> {
  const body = m.body.trim();
  const conversation = await firstValueFrom(
    to.kind === 'teacher'
      ? http.post<DirectConversationDetail>('/api/v1/communication/direct/teachers', {
          teacherUserId: to.teacherUserId,
          studentId,
          body,
        })
      : http.post<DirectConversationDetail>('/api/v1/communication/direct/inbox', {
          studentId,
          categoryId: m.categoryId,
          subject: m.subject.trim(),
          body,
        }),
  );
  return conversation.id;
}
