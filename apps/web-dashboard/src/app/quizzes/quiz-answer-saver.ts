/**
 * Saving a student's answers while they take a quiz (FR-ACA-004.10): one request in flight per question,
 * the latest value wins, what couldn't be sent is kept and tried again. Apart from the components.
 */
import { signal } from '@angular/core';
import type { PaperAnswer } from './quiz-paper';

/** How long a written answer waits for the typing to stop. */
export const TYPING_PAUSE_MS = 800;
export const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];

/** `offline`: the server wasn't reached, or failed. `session`: it no longer knows who is asking. */
export type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'session';

export interface SaverHooks<R> {
  send: (question: string, answer: PaperAnswer) => Promise<R>;
  saved: (response: R) => void;
  /** The attempt takes no more answers: time is up, or it was handed in. Nothing else is sent. */
  closed: () => void;
  /** The server won't take this value; it isn't sent again. */
  refused: (question: string, error: unknown) => void;
}

/** Whether the same request may work later: no connection, a server failure, a timeout or an ended session. */
function failureOf(error: unknown): 'offline' | 'session' | 'closed' | 'refused' {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401) return 'session';
  if (status === 409) return 'closed';
  if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) return 'refused';
  return 'offline';
}

export class AnswerSaver<R> {
  /** Not yet accepted by the server, by question. Kept in memory only. */
  readonly #pending = new Map<string, { answer: PaperAnswer }>();
  readonly #inFlight = new Map<string, Promise<void>>();
  readonly #typing = new Map<string, ReturnType<typeof setTimeout>>();
  /** When each question last changed here, so that an older reading of the server doesn't undo it. */
  readonly #changed = new Map<string, number>();
  #mark = 0;
  #retry: ReturnType<typeof setTimeout> | null = null;
  #retries = 0;
  #failures = 0;
  #closed = false;
  #problem: 'offline' | 'session' | null = null;
  #everSaved: boolean;

  readonly state = signal<SaveState>('idle');

  constructor(
    private readonly hooks: SaverHooks<R>,
    { saved = false }: { saved?: boolean } = {},
  ) {
    this.#everSaved = saved;
    this.#publish();
  }

  /** A new value of a question. A closed one is sent at once; a written one when the typing pauses. */
  set(question: string, answer: PaperAnswer, { typed = false }: { typed?: boolean } = {}): void {
    if (this.#closed) return;
    this.#changed.set(question, ++this.#mark);
    this.#pending.set(question, { answer });
    this.#stopTyping(question);
    if (typed) {
      this.#typing.set(
        question,
        setTimeout(() => {
          this.#typing.delete(question);
          void this.#send(question);
        }, TYPING_PAUSE_MS),
      );
    } else void this.#send(question);
    this.#publish();
  }

  /** Whether something written here isn't on the server yet. */
  hasUnsaved(): boolean {
    return this.#pending.size > 0 || this.#inFlight.size > 0;
  }

  /** Sends now everything that waits. True when the server has it all. */
  async flush(): Promise<boolean> {
    for (const question of [...this.#typing.keys()]) this.#stopTyping(question);
    this.#stopRetry();
    const failures = this.#failures;
    while (this.hasUnsaved() && !this.#closed && this.#failures === failures) {
      const questions = new Set([...this.#pending.keys(), ...this.#inFlight.keys()]);
      await Promise.all([...questions].map((question) => this.#send(question)));
    }
    return !this.hasUnsaved() && this.#failures === failures;
  }

  /** The connection is back, or a wait is over. A question still being typed keeps its pause. */
  retryNow(): void {
    this.#stopRetry();
    for (const question of this.#pending.keys()) {
      if (!this.#typing.has(question)) void this.#send(question);
    }
  }

  /** A point in time, to take before reading the server. */
  mark(): number {
    return this.#mark;
  }

  /** Whether what is here is newer than a reading of the server taken at `mark`. */
  keepsLocal(question: string, mark: number): boolean {
    return this.#pending.has(question) || this.#inFlight.has(question) || (this.#changed.get(question) ?? 0) > mark;
  }

  destroy(): void {
    this.#closed = true;
    for (const question of [...this.#typing.keys()]) this.#stopTyping(question);
    this.#stopRetry();
  }

  #send(question: string): Promise<void> {
    const running = this.#inFlight.get(question);
    if (running) return running;
    const item = this.#pending.get(question);
    if (!item || this.#closed) return Promise.resolve();
    let accepted = false;
    const request = this.hooks
      .send(question, item.answer)
      .then(
        (response) => {
          accepted = true;
          // A newer value may have arrived meanwhile: that one still waits.
          if (this.#pending.get(question) === item) this.#pending.delete(question);
          this.#changed.set(question, ++this.#mark);
          this.#everSaved = true;
          this.#retries = 0;
          const recovered = this.#problem !== null;
          this.#problem = null;
          this.hooks.saved(response);
          if (recovered) this.retryNow();
        },
        (error: unknown) => this.#failed(question, item, error),
      )
      .finally(() => {
        this.#inFlight.delete(question);
        // What was written while this one travelled, unless it is still being typed.
        if (accepted && !this.#typing.has(question)) void this.#send(question);
        this.#publish();
      });
    this.#inFlight.set(question, request);
    this.#publish();
    return request;
  }

  #failed(question: string, item: { answer: PaperAnswer }, error: unknown): void {
    if (this.#closed) return;
    this.#failures++;
    const failure = failureOf(error);
    if (failure === 'closed') {
      this.destroy();
      this.hooks.closed();
    } else if (failure === 'refused') {
      if (this.#pending.get(question) === item) this.#pending.delete(question);
      this.hooks.refused(question, error);
    } else {
      this.#problem = failure;
      this.#retry ??= setTimeout(
        () => {
          this.#retry = null;
          this.retryNow();
        },
        RETRY_DELAYS_MS[Math.min(this.#retries++, RETRY_DELAYS_MS.length - 1)],
      );
    }
  }

  #stopTyping(question: string): void {
    clearTimeout(this.#typing.get(question));
    this.#typing.delete(question);
  }

  #stopRetry(): void {
    if (this.#retry) clearTimeout(this.#retry);
    this.#retry = null;
  }

  #publish(): void {
    const waiting = this.hasUnsaved();
    this.state.set(this.#problem ?? (waiting ? 'saving' : this.#everSaved ? 'saved' : 'idle'));
  }
}
