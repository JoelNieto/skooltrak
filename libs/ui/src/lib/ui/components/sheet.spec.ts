import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Sheet, SheetFooter, SheetSize, SheetWidth } from './sheet';

// jsdom has no modal <dialog>: a small stand-in with the same open / close / close-event contract.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
});

@Component({
  imports: [Sheet, SheetFooter],
  template: `
    <button id="opener" (click)="open.set(true)">Abrir</button>
    <ui-sheet title="Elegir hijo" [size]="size()" [width]="width()" [(open)]="open" (closed)="closedCount = closedCount + 1">
      <p>Contenido</p>
      <div uiSheetFooter><button id="confirm">Confirmar</button></div>
    </ui-sheet>
  `,
})
class Host {
  size = signal<SheetSize>('fit');
  width = signal<SheetWidth>('default');
  open = signal(false);
  closedCount = 0;
}

async function setup(size: SheetSize = 'fit') {
  vi.useFakeTimers();
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.size.set(size);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const dialog = el.querySelector('dialog') as HTMLDialogElement;
  const panel = el.querySelector('.ui-sheet__panel') as HTMLElement;
  const opener = el.querySelector('#opener') as HTMLButtonElement;
  // jsdom drops calc() and dvh from inline styles, so read the heights the sheet computes.
  const sheet = fixture.debugElement.query(By.directive(Sheet)).componentInstance as unknown as { panelHeight: () => string | null };
  const height = () => sheet.panelHeight();
  const open = async () => {
    opener.focus();
    opener.click();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
  };
  const settle = async () => {
    vi.advanceTimersByTime(300);
    await Promise.resolve();
    fixture.detectChanges();
  };
  const pointer = (target: Element, type: string, clientY: number) => {
    const event = new Event(type, { bubbles: true }) as Event & { pointerId: number; clientY: number };
    event.pointerId = 1;
    event.clientY = clientY;
    target.dispatchEvent(event);
    fixture.detectChanges();
  };
  return { height, fixture, host: fixture.componentInstance, el, dialog, panel, opener, open, settle, pointer };
}

describe('Sheet', () => {
  it('is the default width unless asked to be wide (600 px dialog from 640 px)', async () => {
    const { fixture, host, dialog } = await setup();
    expect(dialog.getAttribute('data-width')).toBe('default');
    host.width.set('wide');
    fixture.detectChanges();
    expect(dialog.getAttribute('data-width')).toBe('wide');
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.style.overflow = '';
  });

  it('opens as a modal dialog named by its title, with a handle, "Cerrar" and the footer', async () => {
    const { el, dialog, open } = await setup();
    expect(dialog.open).toBe(false);
    await open();
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute('aria-labelledby')).toBe(el.querySelector('h2')?.id);
    expect(el.querySelector('h2')?.textContent).toContain('Elegir hijo');
    expect(el.querySelector('.ui-sheet__handle')).not.toBeNull();
    expect(el.querySelector('button[aria-label="Cerrar"]')).not.toBeNull();
    expect(el.querySelector('.ui-sheet__footer #confirm')).not.toBeNull();
  });

  it('keeps the dialog unscrolled and focuses "Cerrar" without scrolling', async () => {
    const { el, dialog, open, settle } = await setup();
    // jsdom does not scroll: back scrollTop with a plain value so a forced scroll is observable.
    let top = 0;
    Object.defineProperty(dialog, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => (top = v) });
    const close = el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement;
    const focus = vi.spyOn(close, 'focus');
    await open();
    expect(top).toBe(0);
    expect(document.activeElement).toBe(close);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    top = 120;
    dialog.dispatchEvent(new Event('scroll'));
    expect(top).toBe(0);
    close.click();
    await settle();
    top = 50;
    dialog.dispatchEvent(new Event('scroll'));
    expect(top).toBe(50);
  });

  it('locks page scroll while open and releases it on close', async () => {
    const { el, open, settle } = await setup();
    await open();
    expect(document.body.style.overflow).toBe('hidden');
    (el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await settle();
    expect(document.body.style.overflow).toBe('');
  });

  it('closes with "Cerrar", returns focus to the opener and reports it', async () => {
    const { el, host, dialog, opener, open, settle } = await setup();
    await open();
    opener.blur();
    (el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await settle();
    expect(dialog.open).toBe(false);
    expect(host.open()).toBe(false);
    expect(host.closedCount).toBe(1);
    expect(document.activeElement).toBe(opener);
  });

  it('closes on a tap on the backdrop but not on the panel', async () => {
    const { host, dialog, panel, open, settle } = await setup();
    await open();
    panel.click();
    await settle();
    expect(dialog.open).toBe(true);
    dialog.click();
    await settle();
    expect(dialog.open).toBe(false);
    expect(host.closedCount).toBe(1);
  });

  it('closes on Escape / Android back (the cancel event), animated, without the native close', async () => {
    const { dialog, panel, open, settle, fixture } = await setup();
    await open();
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    fixture.detectChanges();
    expect(cancel.defaultPrevented).toBe(true);
    expect(panel.classList).toContain('ui-sheet__panel--closing');
    await settle();
    expect(dialog.open).toBe(false);
  });

  it('can be reopened after closing', async () => {
    const { dialog, open, settle, el } = await setup();
    await open();
    (el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await settle();
    await open();
    expect(dialog.open).toBe(true);
    expect(el.querySelector('.ui-sheet__panel--closing')).toBeNull();
  });

  it('opens when `open` is set and closes when it is cleared by the owner', async () => {
    const { host, dialog, open, settle, fixture } = await setup();
    await open();
    host.open.set(false);
    fixture.detectChanges();
    await settle();
    expect(dialog.open).toBe(false);
  });

  it('drags the handle down past a third to close, and back to where it was otherwise', async () => {
    const { dialog, panel, el, open, settle, pointer } = await setup();
    await open();
    Object.defineProperty(panel, 'offsetHeight', { value: 300, configurable: true });
    const grab = el.querySelector('.ui-sheet__grab') as HTMLElement;

    pointer(grab, 'pointerdown', 100);
    pointer(grab, 'pointermove', 150);
    expect(panel.style.transform).toBe('translateY(50px)');
    pointer(grab, 'pointerup', 150);
    await settle();
    expect(dialog.open).toBe(true);
    expect(panel.style.transform).toBe('');

    pointer(grab, 'pointerdown', 100);
    pointer(grab, 'pointermove', 250);
    pointer(grab, 'pointerup', 250);
    await settle();
    expect(dialog.open).toBe(false);
  });

  describe('expandable', () => {
    it('opens at half the screen; the handle is a button that expands and collapses', async () => {
      const { height, el, open, fixture } = await setup('expandable');
      await open();
      expect(height()).toBe('50dvh');
      const grab = el.querySelector('button.ui-sheet__grab') as HTMLButtonElement;
      expect(grab.getAttribute('aria-label')).toBe('Expandir');
      expect(grab.getAttribute('aria-expanded')).toBe('false');
      grab.click();
      fixture.detectChanges();
      expect(height()).toBe('100dvh');
      expect(grab.getAttribute('aria-label')).toBe('Contraer');
      grab.click();
      fixture.detectChanges();
      expect(height()).toBe('50dvh');
    });

    it('drags up to full height, then a drag down settles at half before closing', async () => {
      const { height, dialog, panel, el, open, settle, pointer } = await setup('expandable');
      await open();
      Object.defineProperty(panel, 'offsetHeight', { value: 400, configurable: true });
      const grab = el.querySelector('.ui-sheet__grab') as HTMLElement;
      pointer(grab, 'pointerdown', 400);
      pointer(grab, 'pointermove', 300);
      expect(height()).toBe('calc(50dvh + 100px)');
      pointer(grab, 'pointerup', 300);
      expect(height()).toBe('100dvh');

      pointer(grab, 'pointerdown', 100);
      pointer(grab, 'pointermove', 400);
      pointer(grab, 'pointerup', 400);
      expect(height()).toBe('50dvh');
      expect(dialog.open).toBe(true);

      pointer(grab, 'pointerdown', 100);
      pointer(grab, 'pointermove', 400);
      pointer(grab, 'pointerup', 400);
      await settle();
      expect(dialog.open).toBe(false);
    });

    it('a drag does not also toggle through the click that follows it', async () => {
      const { height, el, open, pointer } = await setup('expandable');
      await open();
      const grab = el.querySelector('button.ui-sheet__grab') as HTMLButtonElement;
      pointer(grab, 'pointerdown', 400);
      pointer(grab, 'pointermove', 300);
      pointer(grab, 'pointerup', 300);
      grab.click();
      expect(height()).toBe('100dvh');
    });
  });
});
