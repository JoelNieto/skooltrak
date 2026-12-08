import { Injectable } from '@angular/core';

/** What was typed for one recipient and not sent (COM-006 BR .4, Q1). */
export interface NewMessageDraft {
  body: string;
  subject: string;
  categoryId: string;
}

/** COM-006 BR .4: the draft's key, by recipient and the child the message is about (as the web's dialog keys it). */
export function draftKey(kind: 'teacher' | 'school', recipientId: string, childId: string): string {
  return `${kind}:${recipientId}:${childId}`;
}

/**
 * COM-006 BR .4, Q1: a message typed in the *Nuevo mensaje* sheet and not sent is kept in memory, per
 * recipient, when the sheet closes or the guardian taps *Cambiar*; picking the same recipient again
 * restores it and a successful send clears it. No confirmation. It lives for the app session (both
 * screens that open the sheet, Mensajes and a course, share it), nothing is persisted.
 */
@Injectable({ providedIn: 'root' })
export class NewMessageDrafts {
  readonly #drafts = new Map<string, NewMessageDraft>();

  get(key: string): NewMessageDraft | undefined {
    return this.#drafts.get(key);
  }

  /** Keeps the draft, or forgets the key when there is nothing typed. */
  set(key: string, draft: NewMessageDraft): void {
    if (!draft.body.trim() && !draft.subject.trim()) this.#drafts.delete(key);
    else this.#drafts.set(key, draft);
  }

  delete(key: string): void {
    this.#drafts.delete(key);
  }
}
