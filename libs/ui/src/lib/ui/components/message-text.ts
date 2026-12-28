import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MessageInline, MessageMention, parseMessage, splitAtKeys } from '@/shared';
import { Badge } from './badge';
import { UI_TEXT } from '../i18n/ui-i18n';

/** Where a mention's chip goes: router commands or a path, or `null` to leave the key as plain text. */
export type MentionLink = (mention: MessageMention) => readonly unknown[] | string | null;

/** The web app's chip: the assignment by key (`/assignments/MAT7-12`). */
export const webMentionLink: MentionLink = (mention) => ['/assignments', mention.key];

/** What the template draws, in order: text (maybe bold or italic), a safe link, or an assignment chip. */
interface Piece {
  text: string;
  bold: boolean;
  italic: boolean;
  /** Links only: https, http or mailto (COM-005 BR .1). */
  href?: string;
  chip?: { key: string; title: string; link: readonly unknown[] | string };
}

type View =
  | { kind: 'paragraph'; pieces: Piece[] }
  | { kind: 'list'; ordered: boolean; start: number; items: Piece[][] };

/**
 * A message body, with the formats of COM-005 BR .1 (bold, italic, bulleted and numbered lists, safe
 * links) and the assignment keys the API resolved for this reader (ACA-003 FR .7) drawn as chips. It is
 * built from tokens as Angular nodes: the body is never parsed as HTML. Whitespace and line breaks are
 * kept as written.
 *
 *   <lib-message-text [body]="post.body" [mentions]="post.mentions" />
 *
 * Each paragraph is a `<p>`; lists are `<ul>` / `<ol>`. Links open in a new tab with
 * `rel="noopener noreferrer"`. A chip reads "MAT7-12 · Guía 4: fracciones" on one truncated line and opens
 * `/assignments/MAT7-12`; keys without details stay plain text, and a chip inside bold text is just the chip.
 * Where the chip goes is up to the app (ACA-003-S04): `[link]` takes a function from a mention to router
 * commands (or a path), or `null` for "no page for this one", which leaves the key as plain text. The web's
 * default is `webMentionLink`. `[chipClass]` adds classes to the chip (the phone app adds its tap area).
 */
@Component({
  selector: 'lib-message-text',
  imports: [Badge, NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block space-y-2' },
  // Whitespace-only text between nodes is dropped by Angular; the text itself sits alone in its node, so
  // the body is shown as written (the paragraph keeps white-space: pre-wrap, line breaks are "\n" text).
  template: `
    <ng-template #styled let-p>
      @if (p.bold && p.italic) {
        <strong><em>{{ p.text }}</em></strong>
      } @else if (p.bold) {
        <strong>{{ p.text }}</strong>
      } @else if (p.italic) {
        <em>{{ p.text }}</em>
      } @else {
        <ng-container>{{ p.text }}</ng-container>
      }
    </ng-template>
    <ng-template #pieces let-list>
      @for (part of list; track $index) {
        @if (part.chip; as chip) {
          <a
            uiBadge
            tone="action"
            size="sm"
            class="max-w-full align-bottom no-underline"
            [class]="chipClass()"
            [routerLink]="chip.link"
            [attr.aria-label]="t('message.assignment', { key: chip.key, title: chip.title })"
            ><span class="truncate">{{ chip.key }} · {{ chip.title }}</span></a
          >
        } @else if (part.href; as href) {
          <a
            [href]="href"
            target="_blank"
            rel="noopener noreferrer"
            class="text-action underline underline-offset-2 [overflow-wrap:anywhere]"
            ><ng-container [ngTemplateOutlet]="styled" [ngTemplateOutletContext]="{ $implicit: part }"
          /></a>
        } @else {
          <ng-container [ngTemplateOutlet]="styled" [ngTemplateOutletContext]="{ $implicit: part }" />
        }
      }
    </ng-template>
    @for (block of blocks(); track $index) {
      @if (block.kind === 'paragraph') {
        <p class="whitespace-pre-wrap break-words">
          <ng-container [ngTemplateOutlet]="pieces" [ngTemplateOutletContext]="{ $implicit: block.pieces }" />
        </p>
      } @else if (block.ordered) {
        <ol class="list-decimal space-y-1 ps-6" [attr.start]="block.start">
          @for (item of block.items; track $index) {
            <li class="whitespace-pre-wrap break-words">
              <ng-container [ngTemplateOutlet]="pieces" [ngTemplateOutletContext]="{ $implicit: item }" />
            </li>
          }
        </ol>
      } @else {
        <ul class="list-disc space-y-1 ps-6">
          @for (item of block.items; track $index) {
            <li class="whitespace-pre-wrap break-words">
              <ng-container [ngTemplateOutlet]="pieces" [ngTemplateOutletContext]="{ $implicit: item }" />
            </li>
          }
        </ul>
      }
    }
  `,
})
export class MessageText {
  protected readonly t = inject(UI_TEXT);
  body = input.required<string>();
  /** As the API returned them for the reader; only those with a title become chips. */
  mentions = input<MessageMention[] | null | undefined>([]);
  /** Where each chip goes; a mention it returns `null` for stays plain text. Default: the web's `/assignments/{KEY}`. */
  link = input<MentionLink>(webMentionLink);
  /** Extra classes for every chip. */
  chipClass = input<string>('');

  protected blocks = computed<View[]>(() => {
    const link = this.link();
    const details = new Map<string, { key: string; title: string; link: readonly unknown[] | string }>();
    for (const m of this.mentions() ?? []) {
      const to = m.title ? link(m) : null;
      if (m.title && to) details.set(m.key.toUpperCase(), { key: m.key, title: m.title, link: to });
    }
    const keys = new Set(details.keys());

    const toPieces = (inlines: MessageInline[]): Piece[] =>
      inlines.flatMap((inline): Piece[] => {
        if (inline.kind === 'break') return [{ text: '\n', bold: false, italic: false }];
        const style = { bold: !!inline.bold, italic: !!inline.italic };
        if (inline.kind === 'link') return [{ text: inline.text, href: inline.href, ...style }];
        // Chips only in text; whatever surrounds one keeps the text's own format.
        return splitAtKeys(inline.text, keys).map((p) => ({
          text: p.text,
          ...style,
          chip: 'key' in p ? details.get(p.key) : undefined,
        }));
      });

    const parsed = parseMessage(this.body());
    return parsed.map((block, index): View => {
      if (block.kind === 'list') {
        return { kind: 'list', ordered: block.ordered, start: block.start, items: block.items.map(toPieces) };
      }
      const pieces = toPieces(block.inlines);
      // A blank line before a list: its newline is a break the list's own spacing would otherwise hide.
      if (parsed[index + 1]?.kind === 'list' && block.inlines[block.inlines.length - 1]?.kind === 'break') {
        pieces.push({ text: '\n', bold: false, italic: false });
      }
      return { kind: 'paragraph', pieces };
    });
  });
}
