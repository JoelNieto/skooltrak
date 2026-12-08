import { Icon } from '#/ui/icon';
import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * The bar on top of a conversation, a channel or *Nuevo mensaje*: back to Mensajes, an avatar, the
 * title (the page's heading) and one line of context, with room on the right for a status. It stays
 * on top while the thread scrolls under it, and reaches under the phone's status bar.
 *
 * With `detailsOpen` set (a direct conversation, COM-006 FR .14) the avatar, name and line are one
 * button that opens *Detalles*: a transparent button laid over them, so the title stays the page's
 * heading. `detailsOpen` is the sheet's state (`aria-expanded`), `detailsControls` its id.
 */
@Component({
  selector: 'mob-thread-bar',
  imports: [Icon, RouterLink],
  template: `
    <a routerLink="/messages" class="back" aria-label="Volver a Mensajes"><ui-icon name="chevron-left" /></a>
    <div class="main">
      <ng-content select="[lead]" />
      <div class="text">
        <h1 class="title">{{ heading() }}</h1>
        @if (sub()) {
          <span class="sub">{{ sub() }}</span>
        }
      </div>
      @if (detailsOpen() !== null) {
        <button
          type="button"
          class="hit"
          aria-haspopup="dialog"
          data-testid="details-open"
          [attr.aria-expanded]="detailsOpen()"
          [attr.aria-controls]="detailsControls()"
          [attr.aria-label]="'Detalles de ' + heading()"
          (click)="details.emit()"
        ></button>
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
    .main {
      position: relative;
      flex: 1;
      min-width: 0;
      min-height: 2.75rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    /* The whole of avatar, name and line is the target (at least 44 px tall). */
    .hit {
      position: absolute;
      inset: 0;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-field, 0.5rem);
      background: transparent;
      cursor: pointer;
    }
    .hit:focus-visible {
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
  /** `null`: the bar is not a button. Otherwise whether *Detalles* is open (`aria-expanded`). */
  readonly detailsOpen = input<boolean | null>(null);
  /** The id of the element *Detalles* opens (`aria-controls`). */
  readonly detailsControls = input<string | null>(null);
  /** The bar was pressed. */
  readonly details = output<void>();
}
