import { Component, input, signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  KIT_ARG_TYPES,
  KIT_ARGS,
  PHONE_GLOBALS,
  PHONE_PARAMETERS,
  TABLET_GLOBALS,
  withBrandingAndLargeText,
} from '../stories/sheet-story-kit';
import { Avatar } from './avatar';
import { Button } from './button';
import { OptionGroup, OptionRow } from './option-row';
import { Sheet, SheetFooter, SheetSize } from './sheet';

const NAMES = ['Sofía Herrera', 'Mateo Herrera', 'Lucía Herrera', 'Diego Pérez', 'Valentina Gómez'];

/** A trigger and a sheet with a list of rows, so every story opens and closes the same way. */
@Component({
  selector: 'ui-story-sheet',
  imports: [Sheet, SheetFooter, Button, OptionGroup, OptionRow, Avatar],
  template: `
    <div class="p-4">
      <button uiButton variant="primary" (click)="isOpen.set(true)">Abrir</button>
      <p class="mt-4 text-sm text-ink-muted" data-testid="status">{{ choice() ? 'Elegiste: ' + choice() : 'Sin elegir' }}</p>
      <ui-sheet [title]="title()" [size]="size()" [(open)]="isOpen">
        @if (rows() > 0) {
          <div uiOptionGroup aria-label="Hijo">
            @for (n of rowNames(); track n) {
              <ui-option-row
                [title]="n"
                subtitle="4.° B · Colegio San Agustín"
                mode="radio"
                [selected]="choice() === n"
                (click)="choice.set(n)"
              >
                <ui-avatar uiOptionLead [name]="n" [color]="'teal'" [size]="44" />
              </ui-option-row>
            }
          </div>
        } @else {
          <p class="px-4 pb-6 text-ink">Elige a quién quieres escribir. El panel se ajusta a su contenido.</p>
        }
        @if (footer()) {
          <div uiSheetFooter>
            <button uiButton variant="primary" class="w-full" (click)="isOpen.set(false)">Confirmar</button>
          </div>
        }
      </ui-sheet>
    </div>
  `,
})
class SheetDemo {
  readonly title = input('Elegir hijo');
  readonly size = input<SheetSize>('fit');
  /** Number of rows in the body; 0 for a short paragraph. */
  readonly rows = input(0);
  readonly footer = input(false);
  readonly branding = input('');
  readonly largeText = input(false);

  protected readonly isOpen = signal(false);
  protected readonly choice = signal('');
  protected rowNames() {
    return Array.from({ length: this.rows() }, (_, i) => (i < NAMES.length ? NAMES[i] : `${NAMES[i % NAMES.length]} ${i + 1}`));
  }
}

const meta: Meta<SheetDemo> = {
  title: 'Patterns/Sheet',
  component: SheetDemo,
  decorators: [withBrandingAndLargeText],
  argTypes: {
    ...KIT_ARG_TYPES,
    title: { control: 'text' },
    size: { control: 'inline-radio', options: ['fit', 'expandable'] },
    rows: { control: { type: 'number', min: 0, max: 60 } },
    footer: { control: 'boolean' },
  },
  args: { title: 'Elegir hijo', size: 'fit', rows: 0, footer: false, ...KIT_ARGS },
  globals: PHONE_GLOBALS,
  parameters: {
    ...PHONE_PARAMETERS,
    docs: {
      description: {
        component:
          'Hoja inferior sobre el `<dialog>` nativo. `fit` mide lo que su contenido (máx. 90 %); `expandable` abre a la mitad y se arrastra hasta pantalla completa (también con el asa, que es un botón). Se cierra con "Cerrar", tocando el fondo, Escape, el botón atrás de Android o arrastrando el asa hacia abajo. Desde 640 px es un diálogo centrado.',
      },
    },
  },
};

export default meta;
type Story = StoryObj<SheetDemo>;

/** The open sheet, with the page behind it and the opener. */
async function openSheet(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const opener = canvas.getByRole('button', { name: 'Abrir' });
  await userEvent.click(opener);
  const dialog = await canvas.findByRole('dialog', { name: /Elegir hijo|Nuevo mensaje/ });
  return { canvas, opener, dialog };
}

/**
 * What the browser fires for Escape and for Android's back button. A synthetic key press does not
 * trigger it (browsers only act on trusted keys), so the play tests fire the event itself.
 */
async function cancelDialog(dialog: HTMLElement) {
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
}

/** As tall as its content. Closes with "Cerrar" and gives focus back to "Abrir". */
export const Fit: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, opener, dialog } = await openSheet(canvasElement);
    await expect(dialog).toBeVisible();
    await expect(dialog.contains(document.activeElement)).toBe(true);
    await expect(document.body.style.overflow).toBe('hidden');
    await userEvent.click(canvas.getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(opener).toHaveFocus();
    await expect(document.body.style.overflow).toBe('');
  },
};

/** A tap on the dimmed backdrop closes it. */
export const CloseWithBackdrop: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, opener, dialog } = await openSheet(canvasElement);
    dialog.click();
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(opener).toHaveFocus();
  },
};

/** Escape (and Android's back button, which fires the same event) closes it. */
export const CloseWithEscape: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, opener, dialog } = await openSheet(canvasElement);
    await cancelDialog(dialog);
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(opener).toHaveFocus();
  },
};

/** Opens at half the screen with 30 rows; the footer stays visible. "Expandir" (or dragging the handle up) fills the screen. */
export const ExpandableWithLongList: Story = {
  args: { size: 'expandable', rows: 30, footer: true, title: 'Elegir hijo' },
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openSheet(canvasElement);
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Confirmar' })).toBeVisible());
    const expand = canvas.getByRole('button', { name: 'Expandir' });
    await expect(expand).toHaveAttribute('aria-expanded', 'false');
    // The dialog must not be scrolled (iOS drew the sheet at the top, then jumped it down).
    await expect(dialog.scrollTop).toBe(0);
    await userEvent.click(expand);
    await expect(canvas.getByRole('button', { name: 'Contraer' })).toHaveAttribute('aria-expanded', 'true');
    await expect(dialog).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Confirmar' })).toBeVisible());
  },
};

/** A fixed footer above the home indicator while the body scrolls. */
export const WithFooter: Story = {
  args: { size: 'fit', rows: 12, footer: true },
  play: async ({ canvasElement }) => {
    const { canvas } = await openSheet(canvasElement);
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Confirmar' })).toBeVisible());
  },
};

/** At 640 px and wider the same sheet is a centered dialog. */
export const DialogAt768: Story = {
  name: 'Dialog at 768 px',
  args: { size: 'expandable', rows: 8, footer: true },
  globals: TABLET_GLOBALS,
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    const panel = dialog.querySelector('.ui-sheet__panel') as HTMLElement;
    await expect(panel.getBoundingClientRect().width).toBeLessThanOrEqual(512);
    await expect(getComputedStyle(dialog.querySelector('.ui-sheet__grab') as HTMLElement).display).toBe('none');
  },
};

/** With reduced motion the sheet fades in and out instead of sliding. */
export const ReducedMotion: Story = {
  args: { size: 'fit', rows: 4 },
  render: (args) => ({
    props: args,
    template: `<div data-reduce-motion><ui-story-sheet [title]="title" [size]="size" [rows]="rows" [footer]="footer" [branding]="branding" [largeText]="largeText" /></div>`,
  }),
  play: async ({ canvasElement }) => {
    const { canvas, opener, dialog } = await openSheet(canvasElement);
    const panel = canvasElement.querySelector('.ui-sheet__panel') as HTMLElement;
    await expect(getComputedStyle(panel).animationName).toContain('ui-sheet-fade');
    await cancelDialog(dialog);
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(opener).toHaveFocus();
  },
};

/** Text at 200 % with a school colour: the header wraps, nothing is cut. */
export const LargeTextBranded: Story = {
  args: { size: 'expandable', rows: 6, footer: true, largeText: true, branding: '#0d7a4f', title: 'Elegir hijo' },
};
