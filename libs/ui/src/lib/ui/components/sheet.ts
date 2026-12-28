import {
  afterNextRender,
  Component,
  computed,
  DOCUMENT,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  model,
  OnDestroy,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Icon } from './icon';
import { UI_TEXT } from '../i18n/ui-i18n';

export type SheetSize = 'fit' | 'expandable';
/** `wide` is a 600 px dialog from 640 px up (COM-006 FR .10); the bottom sheet below 640 px is the same. */
export type SheetWidth = 'default' | 'wide';

let nextSheetId = 0;
/** The sheet opens at this fraction of the screen when it is `expandable`. */
const HALF = '50dvh';
/** A drag shorter than this (px) is a tap on the handle, not a drag. */
const TAP_SLOP = 6;

/**
 * The footer of a `ui-sheet`: it stays put under the scrolling body, above the home indicator.
 *
 *   <ui-sheet title="Nuevo mensaje" [(open)]="open">
 *     ...rows...
 *     <div uiSheetFooter><button uiButton class="w-full">Escribir</button></div>
 *   </ui-sheet>
 */
@Directive({
  selector: '[uiSheetFooter]',
  host: {
    class: 'ui-sheet__footer block shrink-0 border-t border-line bg-surface-1 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]',
  },
})
export class SheetFooter {}

/**
 * A bottom sheet on the native `<dialog>` (as `lib-modal`): it slides up over a dimmed backdrop with
 * a grab handle, a title and "Cerrar"; the body scrolls; a `uiSheetFooter` stays fixed. At 640 px
 * and wider the same markup is a centered dialog.
 *
 *   <button (click)="open.set(true)">Abrir</button>
 *   <ui-sheet title="Elegir hijo" size="fit" [(open)]="open">...</ui-sheet>
 *
 * - `fit` is as tall as its content (at most 90 % of the screen); `expandable` opens at half the
 *   screen and goes full height by dragging the handle up or pressing it ("Expandir").
 * - It closes with "Cerrar", a tap on the backdrop, Escape, the Android back button (the dialog's
 *   `cancel`), or by dragging the handle down past a third of the sheet. Dragging is never the
 *   only way: the handle of an expandable sheet is a button too.
 * - Focus stays inside (modal dialog), the page behind does not scroll, and focus returns to
 *   whatever opened it. `closed` fires once the sheet is shut, by any route.
 * - With `prefers-reduced-motion` it fades instead of sliding.
 */
@Component({
  selector: 'ui-sheet',
  imports: [Icon],
  host: { class: 'contents' },
  template: `
    <dialog
      #dialog
      class="ui-sheet"
      [attr.aria-labelledby]="titleId"
      [attr.data-size]="size()"
      [attr.data-width]="width()"
      (cancel)="onCancel($event)"
      (close)="onNativeClose()"
    >
      <div
        #panel
        class="ui-sheet__panel"
        [class.ui-sheet__panel--closing]="closing()"
        [class.ui-sheet__panel--dragging]="dragging()"
        [style.height]="panelHeight()"
        [style.transform]="panelTransform()"
        (animationend)="onAnimationEnd($event)"
      >
        <header class="shrink-0">
          @if (size() === 'expandable') {
            <button
              type="button"
              class="ui-sheet__grab"
              [attr.aria-label]="expanded() ? t('sheet.collapse') : t('sheet.expand')"
              [attr.aria-expanded]="expanded()"
              (click)="onHandleClick()"
              (pointerdown)="dragStart($event)"
              (pointermove)="dragMove($event)"
              (pointerup)="dragEnd($event)"
              (pointercancel)="dragCancel()"
            >
              <span class="ui-sheet__handle"></span>
            </button>
          } @else {
            <div
              class="ui-sheet__grab"
              (pointerdown)="dragStart($event)"
              (pointermove)="dragMove($event)"
              (pointerup)="dragEnd($event)"
              (pointercancel)="dragCancel()"
            >
              <span class="ui-sheet__handle"></span>
            </div>
          }
          <div class="flex items-start gap-2 ps-4 pe-2 pb-2">
            <h2 [id]="titleId" class="min-w-0 flex-1 pt-2 text-lg font-bold wrap-anywhere text-ink-strong">{{ title() }}</h2>
            <button
              type="button"
              class="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-xl text-ink-muted transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              [attr.aria-label]="t('common.close')"
              data-sheet-close
              autofocus
              (click)="requestClose()"
            >
              <ui-icon name="x" />
            </button>
          </div>
        </header>
        <div class="ui-sheet__body min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <ng-content />
        </div>
        <ng-content select="[uiSheetFooter]" />
      </div>
    </dialog>
  `,
  styles: `
    dialog.ui-sheet {
      inset: 0;
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      overflow: hidden;
      /* Not a scroll container: WebKit would scroll it to reveal the offscreen autofocus target. */
      overflow: clip;
    }
    dialog.ui-sheet[open] {
      display: flex;
      align-items: flex-end;
      justify-content: center;
    }
    dialog.ui-sheet::backdrop {
      background: var(--ui-backdrop);
      animation: ui-sheet-fade 250ms var(--ui-ease) both;
    }
    .ui-sheet__panel {
      display: flex;
      flex-direction: column;
      width: 100%;
      max-height: 90dvh;
      overflow: hidden;
      background: var(--ui-surface-1);
      color: var(--ui-ink);
      border-radius: var(--radius-box) var(--radius-box) 0 0;
      box-shadow: var(--ui-shadow-float);
      animation: ui-sheet-up 250ms var(--ui-ease) both;
    }
    dialog.ui-sheet[data-size='expandable'] .ui-sheet__panel {
      max-height: 100dvh;
    }
    .ui-sheet__panel:not(.ui-sheet__panel--dragging) {
      transition:
        height 200ms var(--ui-ease),
        transform 200ms var(--ui-ease);
    }
    .ui-sheet__panel--closing {
      animation: ui-sheet-down 250ms var(--ui-ease) both;
    }
    .ui-sheet__grab {
      display: flex;
      justify-content: center;
      align-items: center;
      width: 100%;
      height: 1.75rem;
      padding: 0;
      border: 0;
      background: transparent;
      touch-action: none;
    }
    button.ui-sheet__grab {
      cursor: grab;
    }
    button.ui-sheet__grab:focus-visible {
      outline: 2px solid var(--color-primary);
      outline-offset: -2px;
    }
    .ui-sheet__handle {
      width: 36px;
      height: 5px;
      border-radius: 9999px;
      background: var(--ui-line-control);
    }
    @keyframes ui-sheet-up {
      from {
        transform: translateY(100%);
      }
    }
    @keyframes ui-sheet-down {
      to {
        transform: translateY(100%);
      }
    }
    @keyframes ui-sheet-fade {
      from {
        opacity: 0;
      }
    }
    @keyframes ui-sheet-fade-out {
      to {
        opacity: 0;
      }
    }
    @keyframes ui-sheet-pop {
      from {
        opacity: 0;
        transform: scale(0.97);
      }
    }
    @keyframes ui-sheet-pop-out {
      to {
        opacity: 0;
        transform: scale(0.97);
      }
    }
    /* Wide screens: the same sheet as a centered dialog. */
    @media (min-width: 640px) {
      dialog.ui-sheet[open] {
        align-items: center;
      }
      .ui-sheet__panel,
      dialog.ui-sheet[data-size='expandable'] .ui-sheet__panel {
        width: min(32rem, calc(100% - 2rem));
        height: auto !important;
        max-height: min(90dvh, 44rem);
        border-radius: var(--radius-box);
        animation-name: ui-sheet-pop;
      }
      dialog.ui-sheet[data-width='wide'] .ui-sheet__panel,
      dialog.ui-sheet[data-width='wide'][data-size='expandable'] .ui-sheet__panel {
        width: min(37.5rem, calc(100% - 2rem));
      }
      .ui-sheet__panel--closing {
        animation-name: ui-sheet-pop-out !important;
      }
      .ui-sheet__grab {
        display: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .ui-sheet__panel,
      dialog.ui-sheet[data-size='expandable'] .ui-sheet__panel {
        animation: ui-sheet-fade 150ms linear both;
        transition: none !important;
      }
      .ui-sheet__panel--closing {
        animation: ui-sheet-fade-out 150ms linear both !important;
      }
      dialog.ui-sheet::backdrop {
        animation-duration: 150ms;
      }
    }
    /* The same, forced by an ancestor with [data-reduce-motion] (Storybook's "Reduced motion"). */
    :host-context([data-reduce-motion]) .ui-sheet__panel,
    :host-context([data-reduce-motion]) dialog.ui-sheet[data-size='expandable'] .ui-sheet__panel {
      animation: ui-sheet-fade 150ms linear both;
      transition: none !important;
    }
    :host-context([data-reduce-motion]) .ui-sheet__panel--closing {
      animation: ui-sheet-fade-out 150ms linear both !important;
    }
    :host-context([data-reduce-motion]) dialog.ui-sheet::backdrop {
      animation-duration: 150ms;
    }
  `,
})
export class Sheet implements OnDestroy {
  readonly #document = inject(DOCUMENT);
  protected readonly t = inject(UI_TEXT);

  /** Names the dialog for screen readers and shows in the header. */
  readonly title = input.required<string>();
  /** `fit`: as tall as its content, at most 90 % of the screen. `expandable`: half the screen, draggable to full. */
  readonly size = input<SheetSize>('fit');
  /** `wide`: a 600 px dialog (instead of 512 px) from 640 px up; the bottom sheet below is unchanged. */
  readonly width = input<SheetWidth>('default');
  /** Whether the sheet is open; two-way bindable. */
  readonly open = model(false);
  /** Fires once the sheet has closed, by whatever route. */
  readonly closed = output<void>();

  protected readonly titleId = `ui-sheet-title-${nextSheetId++}`;
  protected readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  protected readonly closing = signal(false);
  protected readonly dragging = signal(false);
  protected readonly expanded = signal(false);
  /** Finger travel in px since the drag began; negative is up. */
  readonly #dragDy = signal(0);

  protected readonly panelHeight = computed(() => {
    if (this.size() !== 'expandable') return null;
    const dy = this.#dragDy();
    if (this.dragging() && dy < 0) return `calc(${this.expanded() ? '100dvh' : HALF} + ${-dy}px)`;
    return this.expanded() ? '100dvh' : HALF;
  });
  protected readonly panelTransform = computed(() => {
    const dy = this.#dragDy();
    return this.dragging() && dy > 0 ? `translateY(${dy}px)` : null;
  });

  #opener: HTMLElement | null = null;
  #lockedBody: string | null = null;
  #closeTimer: ReturnType<typeof setTimeout> | undefined;
  #dragPointer: number | null = null;
  #dragStartY = 0;
  #dragStartHeight = 0;
  #moved = false;
  #isOpen = false;

  constructor() {
    // A tap on the backdrop lands on the <dialog> itself (the panel fills only the bottom of it).
    // Listened to in code: the dialog is not an interactive element, so Escape (cancel) is the
    // keyboard route and the template linter rightly wants no click handler here.
    afterNextRender(() => this.dialog().nativeElement.addEventListener('click', (e) => this.onDialogClick(e)));
    effect(() => {
      const wantOpen = this.open();
      untracked(() => (wantOpen ? this.#show() : this.requestClose()));
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.#closeTimer);
    this.dialog().nativeElement.removeEventListener('scroll', this.#resetScroll);
    this.#unlockScroll();
  }

  /** Closes with the exit animation; `open` and `closed` follow once it ends. */
  requestClose(): void {
    const dialog = this.dialog().nativeElement;
    if (!dialog.open || this.closing()) return;
    this.closing.set(true);
    // animationend is the normal way out; the timer covers no animation (tests, display: none).
    this.#closeTimer = setTimeout(() => this.#finishClose(), 300);
  }

  protected onCancel(event: Event): void {
    // Escape and Android back: take over so the sheet animates out and the state stays in sync.
    event.preventDefault();
    this.requestClose();
  }

  protected onDialogClick(event: MouseEvent): void {
    // The panel fills the bottom of the dialog; a click on the dialog itself is on the backdrop.
    if (event.target === this.dialog().nativeElement) this.requestClose();
  }

  protected onNativeClose(): void {
    // Closed from outside (dialog.close(), a form method="dialog"): bring the state in line.
    this.#finishClose();
  }

  protected onAnimationEnd(event: AnimationEvent): void {
    if (this.closing() && event.target === this.panel().nativeElement) this.#finishClose();
  }

  protected onHandleClick(): void {
    if (this.#moved) {
      this.#moved = false;
      return;
    }
    this.expanded.update((v) => !v);
  }

  protected dragStart(event: PointerEvent): void {
    if (this.#dragPointer !== null) return;
    this.#dragPointer = event.pointerId;
    this.#dragStartY = event.clientY;
    this.#dragStartHeight = this.panel().nativeElement.offsetHeight;
    this.#moved = false;
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    this.dragging.set(true);
    this.#dragDy.set(0);
  }

  protected dragMove(event: PointerEvent): void {
    if (event.pointerId !== this.#dragPointer) return;
    const dy = event.clientY - this.#dragStartY;
    if (Math.abs(dy) > TAP_SLOP) this.#moved = true;
    // A fit sheet can only be pulled down; an expandable one also grows upward.
    this.#dragDy.set(this.size() === 'fit' ? Math.max(dy, 0) : dy);
  }

  protected dragEnd(event: PointerEvent): void {
    if (event.pointerId !== this.#dragPointer) return;
    const dy = event.clientY - this.#dragStartY;
    const third = this.#dragStartHeight / 3;
    this.#endDrag();
    if (dy > third) {
      // An expanded sheet first settles back to half; from half (or fit) it closes.
      if (this.size() === 'expandable' && this.expanded()) this.expanded.set(false);
      else this.requestClose();
    } else if (this.size() === 'expandable' && dy < -TAP_SLOP * 4) {
      this.expanded.set(true);
    }
  }

  protected dragCancel(): void {
    this.#endDrag();
  }

  #endDrag(): void {
    this.#dragPointer = null;
    this.dragging.set(false);
    this.#dragDy.set(0);
  }

  #show(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) {
      clearTimeout(this.#closeTimer);
      this.closing.set(false);
      return;
    }
    const active = this.#document.activeElement;
    this.#opener = active instanceof HTMLElement ? active : null;
    this.expanded.set(false);
    this.closing.set(false);
    this.#lockScroll();
    this.#isOpen = true;
    dialog.showModal();
    // The panel starts offscreen (translateY(100%)); WebKit scrolls the dialog to reveal the
    // focused control, drawing the sheet at the top. Keep the dialog unscrolled.
    dialog.scrollTop = 0;
    dialog.addEventListener('scroll', this.#resetScroll);
    dialog.querySelector<HTMLElement>('button[data-sheet-close]')?.focus({ preventScroll: true });
  }

  readonly #resetScroll = (): void => {
    const dialog = this.dialog().nativeElement;
    if (dialog.scrollTop !== 0) dialog.scrollTop = 0;
    if (dialog.scrollLeft !== 0) dialog.scrollLeft = 0;
  };

  #finishClose(): void {
    clearTimeout(this.#closeTimer);
    const dialog = this.dialog().nativeElement;
    const wasOpen = this.#isOpen;
    this.#isOpen = false;
    this.closing.set(false);
    this.#endDrag();
    dialog.removeEventListener('scroll', this.#resetScroll);
    if (dialog.open) dialog.close();
    if (!wasOpen) return;
    this.#unlockScroll();
    const opener = this.#opener;
    this.#opener = null;
    // The dialog restores focus itself in browsers; this covers the ones that do not.
    if (opener?.isConnected) opener.focus();
    if (this.open()) this.open.set(false);
    this.closed.emit();
  }

  #lockScroll(): void {
    if (this.#lockedBody !== null) return;
    const body = this.#document.body;
    this.#lockedBody = body.style.overflow;
    body.style.overflow = 'hidden';
  }

  #unlockScroll(): void {
    if (this.#lockedBody === null) return;
    this.#document.body.style.overflow = this.#lockedBody;
    this.#lockedBody = null;
  }
}
