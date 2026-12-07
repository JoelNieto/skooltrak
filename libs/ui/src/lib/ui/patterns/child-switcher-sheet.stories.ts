import { Component, input, signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  KIT_ARG_TYPES,
  KIT_ARGS,
  PHONE_GLOBALS,
  PHONE_PARAMETERS,
  withBrandingAndLargeText,
} from '../stories/sheet-story-kit';
import { ALL_CHILDREN, ChildSwitcherSheet, SwitcherChild, SwitcherState } from './child-switcher-sheet';

const SAN_AGUSTIN = { id: 'sa', name: 'Colegio San Agustín' };
const SANTA_ROSA = { id: 'sr', name: 'Escuela Santa Rosa de Lima' };

const ONE_SCHOOL: SwitcherChild[] = [
  { id: 's1', name: 'Sofía Herrera', group: '4.° B', level: 'Primaria', school: SAN_AGUSTIN, alertCount: 3, colorIndex: 0 },
  { id: 's2', name: 'Mateo Herrera', group: '1.° A', level: 'Primaria', school: SAN_AGUSTIN, alertCount: 0, colorIndex: 1 },
  { id: 's3', name: 'Lucía Herrera de la Vega Fernández', group: null, school: SAN_AGUSTIN, alertCount: 1, colorIndex: 2 },
];
const TWO_SCHOOLS: SwitcherChild[] = [
  ONE_SCHOOL[0],
  ONE_SCHOOL[1],
  { id: 's4', name: 'Diego Herrera', group: '7.° A', level: 'Premedia', school: SANTA_ROSA, alertCount: 2, colorIndex: 3 },
];

/** The pattern in a screen's header: it owns the choice, as a screen does. */
@Component({
  selector: 'ui-story-child-switcher',
  imports: [ChildSwitcherSheet],
  template: `
    <div class="flex flex-col gap-4 p-4">
      <ui-child-switcher-sheet
        [children]="children()"
        [selected]="choice()"
        [showAll]="showAll()"
        [showAlerts]="showAlerts()"
        [state]="state()"
        (choose)="choice.set($event)"
        (retry)="retries.set(retries() + 1)"
      />
      <p class="text-sm text-ink-muted" data-testid="status">Elegido: {{ choice() }}</p>
      <p class="text-sm text-ink-muted" data-testid="retries">Reintentos: {{ retries() }}</p>
    </div>
  `,
})
class SwitcherDemo {
  readonly children = input<SwitcherChild[]>(ONE_SCHOOL);
  readonly initial = input('s1');
  readonly showAll = input(true);
  readonly showAlerts = input(true);
  readonly state = input<SwitcherState>('ready');
  readonly branding = input('');
  readonly largeText = input(false);

  protected readonly choice = signal('');
  protected readonly retries = signal(0);

  constructor() {
    queueMicrotask(() => this.choice.set(this.initial()));
  }
}

const meta: Meta<SwitcherDemo> = {
  title: 'Patterns/Child switcher sheet',
  component: SwitcherDemo,
  decorators: [withBrandingAndLargeText],
  argTypes: {
    ...KIT_ARG_TYPES,
    children: { control: 'object' },
    initial: { control: 'text', description: 'Id del hijo elegido, o "all"' },
    showAll: { control: 'boolean', description: '"Todos los hijos" (Inicio)' },
    showAlerts: { control: 'boolean', description: 'Conteos de alertas y punto (solo Inicio)' },
    state: { control: 'inline-radio', options: ['ready', 'loading', 'error'] },
  },
  args: { children: ONE_SCHOOL, initial: 's1', showAll: true, showAlerts: true, state: 'ready', ...KIT_ARGS },
  globals: PHONE_GLOBALS,
  parameters: {
    ...PHONE_PARAMETERS,
    docs: {
      description: {
        component:
          'La píldora del encabezado y la hoja "Ver información de" para elegir de qué hijo trata la pantalla. Presentacional: recibe los hijos y la elección, y emite `choose`. "Todos los hijos" y los conteos solo en Inicio; los hijos se agrupan por escuela solo cuando hay más de una; con un solo hijo no se muestra nada.',
      },
    },
  },
};

export default meta;
type Story = StoryObj<SwitcherDemo>;

async function openSwitcher(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const pill = canvas.getByRole('button', { name: /^(Sofía|Todos los hijos|Diego|Mateo|Elegir hijo)/ });
  await userEvent.click(pill);
  const dialog = await canvas.findByRole('dialog', { name: 'Ver información de' });
  return { canvas, pill, dialog };
}

/** What Escape and Android's back button fire; a synthetic key press does not (see the sheet stories). */
function cancelDialog(dialog: HTMLElement) {
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
}

/** Three children at one school: no school headings. Choosing a child by tap closes the sheet and changes the choice. */
export const OneSchoolThreeChildren: Story = {
  name: 'One school, three children',
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openSwitcher(canvasElement);
    const rows = within(dialog).getAllByRole('radio');
    await expect(rows).toHaveLength(4);
    await expect(within(dialog).queryByTestId('switcher-school')).toBeNull();
    await expect(within(canvasElement).queryByTestId('child-detail')).toBeNull();
    await expect(rows[0]).toHaveAccessibleName('Todos los hijos, 3 hijos, 4 alertas');
    await expect(rows[1]).toHaveAccessibleName('Sofía Herrera, 4.° B, Colegio San Agustín, 3 alertas');
    await expect(rows[1]).toHaveAttribute('aria-checked', 'true');
    await expect(rows[2]).toHaveTextContent('Al día');
    await expect(rows[3]).toHaveTextContent('Sin grupo');
    await userEvent.click(rows[2]);
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByTestId('status')).toHaveTextContent('Elegido: s2');
    await expect(canvas.getByRole('button', { name: /^Mateo/ })).toHaveFocus();
  },
};

/** Todos from the pill: the pill reads "Todos los hijos" and carries no dot. */
export const ChooseTodos: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openSwitcher(canvasElement);
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Todos los hijos/ }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByTestId('status')).toHaveTextContent(`Elegido: ${ALL_CHILDREN}`);
    await expect(canvas.getByRole('button', { name: 'Todos los hijos' })).toHaveFocus();
  },
};

/** The pill has a dot (said in words) while another child has alerts. */
export const PillDot: Story = {
  name: 'Pill with a dot',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: /^Sofía.*hay alertas en otros hijos/ })).toBeVisible();
  },
};

/** Two schools: a line by the pill names the chosen child's group and school (none on Todos); the sheet groups the children under the crest and name of their school; Todos says "2 escuelas". */
export const TwoSchools: Story = {
  args: { children: TWO_SCHOOLS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('child-detail')).toHaveTextContent('4.° B · Colegio San Agustín');
    const { dialog } = await openSwitcher(canvasElement);
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Diego Herrera/ }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByTestId('child-detail')).toHaveTextContent('7.° A · Escuela Santa Rosa de Lima');
    const second = await openSwitcher(canvasElement);
    await userEvent.click(within(second.dialog).getByRole('radio', { name: /^Todos los hijos/ }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.queryByTestId('child-detail')).toBeNull();
    const { dialog: sheet } = await openSwitcher(canvasElement);
    const headings = within(sheet).getAllByTestId('switcher-school');
    await expect(headings.map((h) => h.textContent?.trim())).toEqual(['Colegio San Agustín', 'Escuela Santa Rosa de Lima']);
    await expect(within(sheet).getAllByRole('radio')[0]).toHaveAccessibleName('Todos los hijos, 3 hijos, 2 escuelas, 5 alertas');
    await expect(within(sheet).getByRole('radio', { name: /^Diego Herrera, 7\.° A, Escuela Santa Rosa de Lima, 2 alertas/ })).toBeVisible();
  },
};

/** Horario: no Todos row, no counts and no dot; the sheet still groups by school. */
export const WithoutTodos: Story = {
  name: 'Without Todos (Horario)',
  args: { children: TWO_SCHOOLS, showAll: false, showAlerts: false },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSwitcher(canvasElement);
    await expect(within(dialog).queryByRole('radio', { name: /Todos/ })).toBeNull();
    await expect(within(dialog).queryByTestId('switcher-count')).toBeNull();
    await expect(within(dialog).queryByText('Al día')).toBeNull();
    await expect(within(dialog).getAllByRole('radio')).toHaveLength(3);
    await expect(within(canvasElement).queryByText(/hay alertas/)).toBeNull();
  },
};

/** One child: nothing to choose, so neither the pill nor the sheet is rendered. */
export const OneChild: Story = {
  args: { children: [ONE_SCHOOL[0]] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /Sofía/ })).toBeNull();
    await expect(canvasElement.querySelector('ui-selector-pill')).toBeNull();
    await expect(canvasElement.querySelector('ui-sheet')).toBeNull();
  },
};

/** Loading: skeleton rows in the sheet. */
export const Loading: Story = {
  args: { children: [], state: 'loading', initial: 'all' },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSwitcher(canvasElement);
    await expect(within(dialog).getAllByTestId('switcher-skeleton')).toHaveLength(3);
    await expect(within(dialog).getByRole('status', { name: 'Cargando hijos' })).toHaveAttribute('aria-busy', 'true');
  },
};

/** Error: a message and "Reintentar", which asks the screen to load again. */
export const ErrorState: Story = {
  name: 'Error',
  args: { children: [], state: 'error', initial: 'all' },
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openSwitcher(canvasElement);
    await expect(within(dialog).getByText('No se pudieron cargar tus hijos.')).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reintentar' }));
    await expect(canvas.getByTestId('retries')).toHaveTextContent('Reintentos: 1');
  },
};

/** Closing without choosing, by the backdrop, "Cerrar" or Escape, keeps the choice and returns focus to the pill. */
export const CloseKeepsChoice: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, pill, dialog } = await openSwitcher(canvasElement);
    dialog.click();
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(pill).toHaveFocus();
    await expect(canvas.getByTestId('status')).toHaveTextContent('Elegido: s1');

    const second = await openSwitcher(canvasElement);
    await userEvent.click(within(second.dialog).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByTestId('status')).toHaveTextContent('Elegido: s1');

    const third = await openSwitcher(canvasElement);
    cancelDialog(third.dialog);
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByRole('button', { name: /^Sofía/ })).toHaveFocus();
    await expect(canvas.getByTestId('status')).toHaveTextContent('Elegido: s1');
  },
};

/** By keyboard: arrows move between rows without choosing; Enter chooses and closes. */
export const ChooseWithKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openSwitcher(canvasElement);
    const rows = within(dialog).getAllByRole('radio');
    rows[1].focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(rows[2]).toHaveFocus();
    await expect(dialog).toBeVisible();
    await expect(canvas.getByTestId('status')).toHaveTextContent('Elegido: s1');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByTestId('status')).toHaveTextContent('Elegido: s2');
    await expect(canvas.getByRole('button', { name: /^Mateo/ })).toHaveFocus();
  },
};

/** A long name wraps to a second line and is never cut. */
export const LongName: Story = {
  play: async ({ canvasElement }) => {
    const { dialog } = await openSwitcher(canvasElement);
    const row = within(dialog).getByRole('radio', { name: /^Lucía Herrera de la Vega Fernández/ });
    await expect(row).toBeVisible();
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  },
};

/** 200 % text. */
export const LargeText: Story = {
  args: { largeText: true, children: TWO_SCHOOLS },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSwitcher(canvasElement);
    await expect(within(dialog).getAllByRole('radio')).toHaveLength(4);
  },
};
