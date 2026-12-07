import type { Signal } from '@angular/core';

/** One suggestion of a `uiMentionTrigger` list. The app decides what it stands for. */
export interface MentionOption {
  id: string;
  /** What replaces the typed `#query` (a space follows it). */
  insertText: string;
  /** Bold first part of the row, e.g. a key. */
  label: string;
  description?: string;
  /** Muted second line. */
  meta?: string;
}

/**
 * What the app gives `uiMentionTrigger`: the options for the text typed after the trigger, and a way to
 * be told that text. The directive knows nothing about where the options come from.
 */
export interface MentionSource {
  readonly options: Signal<readonly MentionOption[]>;
  /** While true the list shows skeleton rows and nothing can be picked. */
  readonly loading: Signal<boolean>;
  /** Called with the text after the trigger as it changes, and with `null` when the list closes. */
  search(query: string | null): void;
  /** Muted line composers show under the text box, e.g. "Escribe # para mencionar una asignación". */
  readonly hint?: string;
  /** Shown when nothing matches. */
  readonly emptyText?: string;
}
