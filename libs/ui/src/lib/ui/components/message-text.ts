import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MessageMention, splitAtKeys } from '@/shared';
import { Badge } from './badge';

/** Where a mention's chip goes: router commands or a path, or `null` to leave the key as plain text. */
export type MentionLink = (mention: MessageMention) => readonly unknown[] | string | null;

/** The web app's chip: the assignment by key (`/assignments/MAT7-12`). */
export const webMentionLink: MentionLink = (mention) => ['/assignments', mention.key];

/**
 * A message body as text, with the assignment keys the API resolved for this reader (ACA-003 FR .7)
 * drawn as chips. Keys without details, and everything else, stay plain text; the body is never
 * parsed as HTML. Whitespace and line breaks are kept as written.
 *
 *   <lib-message-text [body]="post.body" [mentions]="post.mentions" />
 *
 * A chip reads "MAT7-12 · Guía 4: fracciones" on one truncated line and opens `/assignments/MAT7-12`.
 * Where the chip goes is up to the app (ACA-003-S04): `[link]` takes a function from a mention to router
 * commands (or a path), or `null` for "no page for this one", which leaves the key as plain text. The web's
 * default is `webMentionLink`. `[chipClass]` adds classes to the chip (the phone app adds its tap area).
 */
@Component({
  selector: 'lib-message-text',
  imports: [Badge, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  // The paragraph keeps the message a paragraph for assistive technology. Whitespace-only text between
  // nodes is dropped by Angular; the text itself sits alone in its node, so the body is shown as written.
  template: `
    <p class="whitespace-pre-wrap break-words">
    @for (part of parts(); track $index) {
      @if (part.chip; as chip) {
        <a
          uiBadge
          tone="action"
          size="sm"
          class="max-w-full align-bottom no-underline"
          [class]="chipClass()"
          [routerLink]="chip.link"
          [attr.aria-label]="'Asignación ' + chip.key + ', ' + chip.title"
          ><span class="truncate">{{ chip.key }} · {{ chip.title }}</span></a
        >
      } @else {
        <ng-container>{{ part.text }}</ng-container>
      }
    }
    </p>
  `,
})
export class MessageText {
  body = input.required<string>();
  /** As the API returned them for the reader; only those with a title become chips. */
  mentions = input<MessageMention[] | null | undefined>([]);
  /** Where each chip goes; a mention it returns `null` for stays plain text. Default: the web's `/assignments/{KEY}`. */
  link = input<MentionLink>(webMentionLink);
  /** Extra classes for every chip. */
  chipClass = input<string>('');

  protected parts = computed(() => {
    const link = this.link();
    const details = new Map<string, { key: string; title: string; link: readonly unknown[] | string }>();
    for (const m of this.mentions() ?? []) {
      const to = m.title ? link(m) : null;
      if (m.title && to) details.set(m.key.toUpperCase(), { key: m.key, title: m.title, link: to });
    }
    return splitAtKeys(this.body(), new Set(details.keys())).map((p) => ({
      text: p.text,
      chip: 'key' in p ? details.get(p.key) : undefined,
    }));
  });
}
