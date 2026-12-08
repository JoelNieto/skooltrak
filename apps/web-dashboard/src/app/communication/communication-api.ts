import type {
  ChannelDetail,
  ChannelPost,
  ChannelReceipt,
  ChannelReplyThread,
  ChannelScopeKey,
  ChannelSettings,
  ChannelSummary,
  ChannelTarget,
  CommunicationUnread,
  DirectConversationDetail,
  DirectRecipient,
  DirectInboxSchool,
  DirectPreferences,
  DirectReport,
  DirectTeacher,
  InboxCategory,
  InboxConversationDetail,
  InboxHandler,
} from '@/shared';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom, Subject, switchMap, merge, timer } from 'rxjs';

const API = '/api/v1/communication';
const UNREAD_POLL_MS = 60_000;

export interface CreateChannel extends Partial<ChannelSettings> {
  scope: ChannelScopeKey;
  targetId?: string;
  name: string;
  audienceStudents: boolean;
  audienceParents: boolean;
}

/**
 * COM-003 data access: channels (one-to-many) and direct messages (staff ↔ parent). Lists and
 * detail views read through `httpResource` in the pages; writes go through here.
 */
@Injectable({ providedIn: 'root' })
export class CommunicationApi {
  #http = inject(HttpClient);
  #refreshUnread = new Subject<void>();

  /** FR .15: sidebar badges. Polls, and refreshes right after the caller reads something. */
  readonly unread = rxResource({
    stream: () =>
      merge(timer(0, UNREAD_POLL_MS), this.#refreshUnread).pipe(
        switchMap(() => this.#http.get<CommunicationUnread>(`${API}/unread`)),
      ),
    defaultValue: { channels: 0, direct: 0, inbox: 0 },
  });

  refreshUnread() {
    this.#refreshUnread.next();
  }

  // ── Channels ────────────────────────────────────────────────────────────

  targets(scope: ChannelScopeKey, schoolId?: string) {
    const params: Record<string, string> = { scope };
    if (schoolId) params['schoolId'] = schoolId;
    return firstValueFrom(this.#http.get<ChannelTarget[]>(`${API}/channels/targets`, { params }));
  }

  createChannel(input: CreateChannel) {
    return firstValueFrom(this.#http.post<ChannelSummary>(`${API}/channels`, input));
  }

  updateChannel(id: string, input: Partial<ChannelSettings> & { archived?: boolean }) {
    return firstValueFrom(this.#http.patch<ChannelSummary>(`${API}/channels/${id}`, input));
  }

  channel(id: string) {
    return firstValueFrom(this.#http.get<ChannelDetail>(`${API}/channels/${id}`));
  }

  async markChannelRead(id: string) {
    const result = await firstValueFrom(this.#http.post<{ marked: number }>(`${API}/channels/${id}/read`, {}));
    if (result.marked) this.refreshUnread();
    return result;
  }

  createPost(channelId: string, body: string, requiresConfirmation: boolean) {
    return firstValueFrom(
      this.#http.post<ChannelPost>(`${API}/channels/${channelId}/posts`, { body, requiresConfirmation }),
    );
  }

  deletePost(channelId: string, postId: string) {
    return firstValueFrom(this.#http.delete<{ id: string }>(`${API}/channels/${channelId}/posts/${postId}`));
  }

  confirm(channelId: string, postId: string) {
    return firstValueFrom(
      this.#http.post<{ confirmedAt: string }>(`${API}/channels/${channelId}/posts/${postId}/confirm`, {}),
    );
  }

  receipts(channelId: string, postId: string) {
    return firstValueFrom(this.#http.get<ChannelReceipt[]>(`${API}/channels/${channelId}/posts/${postId}/receipts`));
  }

  replies(channelId: string, postId: string) {
    return firstValueFrom(this.#http.get<ChannelReplyThread[]>(`${API}/channels/${channelId}/posts/${postId}/replies`));
  }

  reply(channelId: string, postId: string, body: string, threadUserId?: string) {
    return firstValueFrom(
      this.#http.post<ChannelReplyThread>(`${API}/channels/${channelId}/posts/${postId}/replies`, {
        body,
        ...(threadUserId ? { threadUserId } : {}),
      }),
    );
  }

  /** The open channel the caller manages for this course or group, if any. */
  async managedChannelFor(scope: 'COURSE' | 'CLASS_GROUP', targetId: string): Promise<string | null> {
    const channels = await firstValueFrom(this.#http.get<ChannelSummary[]>(`${API}/channels`));
    const key = scope === 'COURSE' ? 'courseId' : 'classGroupId';
    return (
      channels.find((c) => c.role === 'MANAGER' && !c.archived && c.scope === scope && c[key] === targetId)?.id ?? null
    );
  }

  // ── Direct ──────────────────────────────────────────────────────────────

  recipients(q: string) {
    return firstValueFrom(this.#http.get<DirectRecipient[]>(`${API}/direct/recipients`, { params: { q } }));
  }

  /** COM-003 FR .12: staff start (or reopen) the conversation with a guardian, optionally with the first message. */
  startDirect(parentUserId: string, studentId?: string, body?: string) {
    return firstValueFrom(
      this.#http.post<DirectConversationDetail>(`${API}/direct`, {
        parentUserId,
        ...(studentId ? { studentId } : {}),
        ...(body ? { body } : {}),
      }),
    );
  }

  /** COM-004 FR .1: the teachers a parent may write to about a child. */
  directTeachers(studentId: string) {
    return firstValueFrom(this.#http.get<DirectTeacher[]>(`${API}/direct/teachers`, { params: { studentId } }));
  }

  /** COM-004 FR .2: a parent starts (or reopens) the conversation with a child's teacher. */
  startTeacherDirect(teacherUserId: string, studentId: string, body: string) {
    return firstValueFrom(
      this.#http.post<DirectConversationDetail>(`${API}/direct/teachers`, { teacherUserId, studentId, body }),
    );
  }

  /** COM-004 FR .7: the school inbox the parent may write to about a child (empty while it has no handler). */
  inboxSchools(studentId: string) {
    return firstValueFrom(this.#http.get<DirectInboxSchool[]>(`${API}/direct/schools`, { params: { studentId } }));
  }

  /** COM-004 FR .7: a parent writes to "Personal de la escuela". */
  startInbox(studentId: string, categoryId: string, subject: string, body: string) {
    return firstValueFrom(
      this.#http.post<DirectConversationDetail>(`${API}/direct/inbox`, { studentId, categoryId, subject, body }),
    );
  }

  /** COM-004 FR .12: any handler moves an open conversation to another category. */
  changeInboxCategory(conversationId: string, categoryId: string) {
    return firstValueFrom(this.#http.patch<InboxConversationDetail>(`${API}/inbox/${conversationId}`, { categoryId }));
  }

  /** COM-004 FR .16: a school's inbox categories, for its admins. */
  inboxCategories(schoolId: string) {
    return firstValueFrom(this.#http.get<InboxCategory[]>(`${API}/inbox/schools/${schoolId}/categories`));
  }

  createInboxCategory(schoolId: string, input: { name: string; defaultAssigneeUserId?: string | null }) {
    return firstValueFrom(this.#http.post<InboxCategory[]>(`${API}/inbox/schools/${schoolId}/categories`, input));
  }

  updateInboxCategory(
    schoolId: string,
    categoryId: string,
    input: { name?: string; active?: boolean; move?: 'UP' | 'DOWN'; defaultAssigneeUserId?: string | null },
  ) {
    return firstValueFrom(
      this.#http.patch<InboxCategory[]>(`${API}/inbox/schools/${schoolId}/categories/${categoryId}`, input),
    );
  }

  removeInboxCategory(schoolId: string, categoryId: string) {
    return firstValueFrom(
      this.#http.delete<InboxCategory[]>(`${API}/inbox/schools/${schoolId}/categories/${categoryId}`),
    );
  }

  /** COM-004 FR .11: a handler answers in the school inbox. */
  sendInbox(conversationId: string, body: string) {
    return firstValueFrom(
      this.#http.post<{ id: string; createdAt: string }>(`${API}/inbox/${conversationId}/messages`, { body }),
    );
  }

  /** COM-004 FR .10: take (no assignee) or assign an inbox conversation. */
  assignInbox(conversationId: string, assigneeUserId?: string) {
    return firstValueFrom(
      this.#http.post<InboxConversationDetail>(
        `${API}/inbox/${conversationId}/assign`,
        assigneeUserId ? { assigneeUserId } : {},
      ),
    );
  }

  /** COM-004 FR .12: the assignee or an admin marks an inbox conversation resolved. */
  resolveInbox(conversationId: string) {
    return firstValueFrom(this.#http.post<InboxConversationDetail>(`${API}/inbox/${conversationId}/resolve`, {}));
  }

  /** COM-004 FR .12: any handler reopens a resolved inbox conversation. */
  reopenInbox(conversationId: string) {
    return firstValueFrom(this.#http.post<InboxConversationDetail>(`${API}/inbox/${conversationId}/reopen`, {}));
  }

  /** COM-004 FR .15: admins choose who handles a school's inbox. */
  inboxHandlers(schoolId: string) {
    return firstValueFrom(
      this.#http.get<{ handlers: InboxHandler[]; candidates: InboxHandler[] }>(
        `${API}/inbox/schools/${schoolId}/handlers`,
      ),
    );
  }

  addInboxHandler(schoolId: string, userId: string) {
    return firstValueFrom(this.#http.post<InboxHandler[]>(`${API}/inbox/schools/${schoolId}/handlers`, { userId }));
  }

  /** COM-004 FR .17: invite office staff (new STAFF account) straight into a school's inbox. */
  inviteStaff(schoolId: string, invite: { firstName: string; lastName: string; email: string }) {
    return firstValueFrom(this.#http.post<InboxHandler[]>(`${API}/inbox/schools/${schoolId}/invitations`, invite));
  }

  /** The invitation email again, for someone who hasn't set up their account (shared with teachers and students). */
  resendInvitation(email: string) {
    return firstValueFrom(this.#http.post<boolean>('/api/v1/auth/resend-invitation', { email }));
  }

  removeInboxHandler(schoolId: string, userId: string) {
    return firstValueFrom(this.#http.delete<InboxHandler[]>(`${API}/inbox/schools/${schoolId}/handlers/${userId}`));
  }

  /** COM-003 FR .20: a participant reports the conversation. */
  reportDirect(conversationId: string, reason: string) {
    return firstValueFrom(this.#http.post<DirectReport>(`${API}/direct/${conversationId}/report`, { reason }));
  }

  /** COM-004 FR .5, .6 (teachers): the caller's direct-message preferences, for the Preferencias dialog. */
  directPreferences() {
    return firstValueFrom(this.#http.get<DirectPreferences>(`${API}/direct/preferences`));
  }

  /** COM-004 FR .5, .6: switch parent-started messages on or off and set the horario de atención. */
  updateDirectPreferences(preferences: Partial<DirectPreferences>) {
    return firstValueFrom(this.#http.put<DirectPreferences>(`${API}/direct/preferences`, preferences));
  }

  /** COM-003 FR .20: an admin resolves a report with a note. */
  resolveDirectReport(reportId: string, resolution: string) {
    return firstValueFrom(this.#http.post<DirectReport>(`${API}/direct/reports/${reportId}/resolve`, { resolution }));
  }

  sendDirect(conversationId: string, body: string) {
    return firstValueFrom(
      this.#http.post<{ id: string; createdAt: string }>(`${API}/direct/${conversationId}/messages`, { body }),
    );
  }
}
