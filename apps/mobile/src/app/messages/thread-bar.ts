import { Icon } from '#/ui/icon';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * The bar on top of a conversation, a channel or *Nuevo mensaje*: back to Mensajes, an avatar, the
 * title (the page's heading) and one line of context, with room on the right for a status. It stays
 * on top while the thread scrolls under it, and reaches under the phone's status bar.
 */
@Component({
  selector: 'mob-thread-bar',
  imports: [Icon, RouterLink],
  template: `
    <a routerLink="/messages" class="back" aria-label="Volver a Mensajes"><ui-icon name="chevron-left" /></a>
    <ng-content select="[lead]" />
    <div class="text">
      <h1 class="title">{{ heading() }}</h1>
      @if (sub()) {
        <span class="sub">{{ sub() }}</span>
      }
    </div>
    <ng-content />
  `,
  styles: `
    :host {
      position: sticky;
      top: 0;
      z-index: 8;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-top: calc(-1 * env(safe-area-inset-top));
      padding: calc(env(safe-area-inset-top) + 0.375rem) 0.75rem 0.375rem 0.25rem;
      border-bottom: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .back {
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      color: var(--ui-ink-strong);
      font-size: 1.5rem;
    }
    .back:focus-visible {
      outline: 2px solid var(--ui-action);
      outline-offset: -2px;
    }
    .text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .title {
      margin: 0;
      font-size: 1rem;
      line-height: 1.375rem;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sub {
      font-size: 0.8125rem;
      line-height: 1.125rem;
      color: var(--ui-ink-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class ThreadBar {
  readonly heading = input.required<string>();
  readonly sub = input<string | null>(null);
}
