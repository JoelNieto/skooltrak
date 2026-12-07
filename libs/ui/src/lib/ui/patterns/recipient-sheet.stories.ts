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
import { RecipientChild, RecipientChoice, RecipientSheet, RecipientState, SheetRecipient } from './recipient-sheet';

const SAN_AGUSTIN = { id: 'sa', name: 'Colegio San Agustín' };

const KIDS: RecipientChild[] = [
  { id: 's1', name: 'Sofía Herrera', group: '4.° B', school: SAN_AGUSTIN, colorIndex: 0 },
  { id: 's2', name: 'Mateo Herrera', group: '1.° A', school: SAN_AGUSTIN, colorIndex: 1 },
];

const TOMAS: SheetRecipient = {
  id: 'tomas',
  kind: 'teacher',
  name: 'Tomás Rodríguez',
  homeroomOf: '4.° B',
  courses: ['Matemáticas 4.°', 'Ciencias 4.°'],
  officeHours: 'Martes y jueves, 2:00 p. m.',
};
const OLGA: SheetRecipient = { id: 'olga', kind: 'teacher', name: 'Olga Núñez de la Vega Fernández', courses: ['Español 4.°'] };
const SCHOOL: SheetRecipient = { id: 'school-sa', kind: 'school', name: 'Colegio San Agustín' };
const TEACHERS: SheetRecipient[] = [TOMAS, OLGA, SCHOOL];

/** Mateo's list: Olga teaches both children, Tomás only Sofía. */
const MATEO_TEACHERS: SheetRecipient[] = [
  { id: 'olga', kind: 'teacher', name: 'Olga Núñez de la Vega Fernández', courses: ['Español 1.°'] },
  { id: 'pablo', kind: 'teacher', name: 'Pablo Ibáñez', homeroomOf: '1.° A', courses: ['Matemáticas 1.°'] },
  SCHOOL,
];

const MANY: SheetRecipient[] = [
  TOMAS,
  OLGA,
  { id: 'ines', kind: 'teacher', name: 'Inés Álvarez', courses: ['Música 4.°'] },
  { id: 'jose', kind: 'teacher', name: 'José Peña', courses: ['Educación física 4.°'] },
  { id: 'luz', kind: 'teacher', name: 'Luz Marina Castillo', courses: ['Inglés 4.°'] },
  { id: 'raul', kind: 'teacher', name: 'Raúl Mendoza', courses: ['Sociales 4.°'] },
  { id: 'ana', kind: 'teacher', name: 'Ana Quintero', courses: ['Artes 4.°'] },
  { id: 'beto', kind: 'teacher', name: 'Alberto Díaz', courses: ['Tecnología 4.°'] },
  SCHOOL,
];

/** The sheet as a screen hosts it: a button opens it, the screen owns the child and loads the recipients. */
@Component({
  selector: 'ui-story-recipient-sheet',
  imports: [RecipientSheet],
  template: `
    <div class="flex flex-col gap-4 p-4">
      <button type="button" class="btn btn-primary min-h-11" (click)="open.set(true)">Escribir</button>
      <ui-recipient-sheet
        [children]="children()"
        [(child)]="childId"
        [recipients]="current()"
        [recipient]="preChosen()"
        [state]="state()"
        [offline]="offline()"
        [(open)]="open"
        (confirm)="confirmed.set($event)"
        (retry)="retries.set(retries() + 1)"
      />
      <p class="text-sm text-ink-muted" data-testid="status">Enviado: {{ sent() }}</p>
      <p class="text-sm text-ink-muted" data-testid="confirmed">
        Escribir a: {{ confirmed() ? confirmed()!.childId + ' / ' + confirmed()!.recipient.id : 'nadie' }}
      </p>
      <p class="text-sm text-ink-muted" data-testid="retries">Reintentos: {{ retries() }}</p>
    </div>
  `,
})
class RecipientDemo {
  readonly children = input<RecipientChild[]>(KIDS);
  readonly recipients = input<SheetRecipient[]>(TEACHERS);
  readonly preChosen = input<string | null>(null);
  readonly state = input<RecipientState>('ready');
  readonly offline = input(false);
  readonly branding = input('');
  readonly largeText = input(false);

  protected readonly open = signal(false);
  protected readonly childId = signal('s1');
  protected readonly confirmed = signal<RecipientChoice | null>(null);
  protected readonly retries = signal(0);
  /** Nothing is ever sent from the sheet: only the composer sends. */
  protected readonly sent = signal(0);

  protected current(): SheetRecipient[] {
    return this.childId() === 's2' && this.recipients() === TEACHERS ? MATEO_TEACHERS : this.recipients();
  }
}

const meta: Meta<RecipientDemo> = {
  title: 'Patterns/Recipient sheet',
  component: RecipientDemo,
  decorators: [withBrandingAndLargeText],
  argTypes: {
    ...KIT_ARG_TYPES,
    children: { control: 'object' },
    recipients: { control: 'object' },
    preChosen: { control: 'text', description: 'Id del destinatario elegido al abrir (la tarjeta del docente)' },
    state: { control: 'inline-radio', options: ['ready', 'loading', 'error'] },
    offline: { control: 'boolean', description: 'Sin conexión: el botón queda desactivado' },
  },
  args: { children: KIDS, recipients: TEACHERS, preChosen: null, state: 'ready', offline: false, ...KIT_ARGS },
  globals: PHONE_GLOBALS,
  parameters: {
    ...PHONE_PARAMETERS,
    docs: {
      description: {
        component:
          'La hoja "Nuevo mensaje": elegir hijo (Sobre), elegir a quién escribir (docentes y personal de la escuela) y tocar "Escribir a …". Presentacional: recibe los hijos, los destinatarios del hijo elegido y su estado; emite `childChange` y `confirm`. Con más de ocho destinatarios aparece la búsqueda. El mensaje se escribe en la pantalla completa que sigue, no aquí.',
      },
    },
  },
};

export default meta;
type Story = StoryObj<RecipientDemo>;

async function openSheet(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const trigger = canvas.getByRole('button', { name: 'Escribir' });
  await userEvent.click(trigger);
  const dialog = await canvas.findByRole('dialog', { name: 'Nuevo mensaje' });
  return { canvas, trigger, dialog };
}

const confirmButton = (dialog: HTMLElement) => within(dialog).getByTestId('recipient-confirm');

function cancelDialog(dialog: HTMLElement) {
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
}

/** Two children, the teachers and the school: tap a teacher, the button names them, confirming closes the sheet. */
export const TwoChildrenTeachersAndSchool: Story = {
  name: 'Two children, teachers and school',
  play: async ({ canvasElement }) => {
    const { canvas, trigger, dialog } = await openSheet(canvasElement);
    const d = within(dialog);
    await expect(d.getByRole('button', { name: /Sofía/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(d.getByRole('button', { name: /Mateo/ })).toHaveAttribute('aria-pressed', 'false');
    await expect(d.getByTestId('recipient-child-detail')).toHaveTextContent('4.° B · Colegio San Agustín');
    const headings = d.getAllByTestId('recipient-heading').map((h) => h.textContent?.trim());
    await expect(headings).toEqual(['Docentes de 4.° B', 'Escuela']);
    const rows = d.getAllByRole('radio');
    await expect(rows).toHaveLength(3);
    await expect(rows[0]).toHaveTextContent('Consejero/a de 4.° B · Matemáticas 4.° · Ciencias 4.°');
    await expect(rows[0]).toHaveTextContent('Horario de atención: Martes y jueves, 2:00 p. m.');
    await expect(rows[2]).toHaveTextContent('Personal de la escuela · Colegio San Agustín');
    await expect(rows[2]).toHaveTextContent('Pagos, documentos, horarios, transporte…');
    await expect(confirmButton(dialog)).toBeDisabled();
    await expect(confirmButton(dialog)).toHaveTextContent('Escribir');
    await userEvent.click(rows[0]);
    await expect(rows[0]).toHaveAttribute('aria-checked', 'true');
    await expect(confirmButton(dialog)).toBeEnabled();
    await expect(confirmButton(dialog)).toHaveTextContent('Escribir a Tomás Rodríguez');
    await userEvent.click(rows[2]);
    await expect(rows[0]).toHaveAttribute('aria-checked', 'false');
    await expect(confirmButton(dialog)).toHaveTextContent('Escribir a la escuela');
    await userEvent.click(rows[0]);
    await userEvent.click(confirmButton(dialog));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByTestId('confirmed')).toHaveTextContent('Escribir a: s1 / tomas');
    await expect(trigger).toHaveFocus();
  },
};

/** Changing the child loads that child's list and clears the choice, unless the same person teaches both. */
export const ChangeChild: Story = {
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    const d = within(dialog);
    await userEvent.click(d.getAllByRole('radio')[0]);
    await userEvent.click(d.getByRole('button', { name: /Mateo/ }));
    await expect(d.getByRole('button', { name: /Mateo/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(d.getByTestId('recipient-child-detail')).toHaveTextContent('1.° A · Colegio San Agustín');
    await expect(d.getAllByTestId('recipient-heading')[0]).toHaveTextContent('Docentes de 1.° A');
    await expect(d.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    await expect(confirmButton(dialog)).toBeDisabled();

    // Olga teaches both: choose her on Mateo, go back to Sofía, she stays chosen.
    await userEvent.click(d.getByRole('radio', { name: /^Olga/ }));
    await userEvent.click(d.getByRole('button', { name: /Sofía/ }));
    await expect(d.getByRole('radio', { name: /^Olga/ })).toHaveAttribute('aria-checked', 'true');
    await expect(confirmButton(dialog)).toHaveTextContent('Escribir a Olga');
  },
};

/** One child: no Sobre pills. */
export const OneChild: Story = {
  args: { children: [KIDS[0]] },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    await expect(within(dialog).queryByText('Sobre')).toBeNull();
    await expect(within(dialog).queryByTestId('recipient-child-detail')).toBeNull();
    await expect(within(dialog).getAllByRole('radio')).toHaveLength(3);
  },
};

/** From a course's teacher card: the teacher is already chosen and the button is enabled. */
export const TeacherPreChosen: Story = {
  name: 'Teacher pre-chosen',
  args: { preChosen: 'olga' },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    await expect(within(dialog).getByRole('radio', { name: /^Olga/ })).toHaveAttribute('aria-checked', 'true');
    await expect(confirmButton(dialog)).toBeEnabled();
    await expect(confirmButton(dialog)).toHaveTextContent('Escribir a Olga Núñez de la Vega Fernández');
  },
};

/** More than eight recipients: the search filters by name or course, ignoring accents and case; no match says so. */
export const SearchResultsAndNone: Story = {
  name: 'Search, results and none',
  args: { recipients: MANY },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    const d = within(dialog);
    const search = d.getByRole('searchbox', { name: 'Buscar docente o materia' });
    await expect(search).toHaveAttribute('placeholder', 'Buscar docente o materia');
    await expect(d.getAllByRole('radio')).toHaveLength(9);
    await userEvent.type(search, 'MATEMATICAS');
    await expect(d.getAllByRole('radio')).toHaveLength(1);
    await expect(d.getByRole('radio', { name: /^Tomás/ })).toBeVisible();
    await userEvent.clear(search);
    await userEvent.type(search, 'ines');
    await expect(d.getByRole('radio', { name: /^Inés/ })).toBeVisible();
    await expect(d.getAllByRole('radio')).toHaveLength(1);
    await userEvent.clear(search);
    await userEvent.type(search, 'zzz');
    await expect(d.queryAllByRole('radio')).toHaveLength(0);
    await expect(d.getByTestId('recipient-none')).toHaveTextContent('Sin resultados para «zzz».');
    await userEvent.clear(search);
    await expect(d.getAllByRole('radio')).toHaveLength(9);
  },
};

/** Eight or fewer: no search field. */
export const NoSearchUnderNine: Story = {
  name: 'No search with few recipients',
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    await expect(within(dialog).queryByRole('searchbox')).toBeNull();
  },
};

/** Nobody to write to about this child. */
export const NoRecipients: Story = {
  name: 'No recipients',
  args: { recipients: [] },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    await expect(within(dialog).getByTestId('recipient-empty')).toHaveTextContent(
      'Por ahora no hay docentes ni personal de la escuela a quien escribir sobre este hijo.',
    );
    await expect(within(dialog).queryAllByRole('radio')).toHaveLength(0);
    await expect(confirmButton(dialog)).toBeDisabled();
  },
};

/** Without a connection the sheet opens from what was loaded, but the button waits for the signal. */
export const Offline: Story = {
  args: { offline: true, preChosen: 'tomas' },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    await expect(within(dialog).getByTestId('recipient-offline')).toHaveTextContent(
      'Sin conexión: podrás hacerlo cuando vuelvas a tener señal.',
    );
    await expect(confirmButton(dialog)).toBeDisabled();
  },
};

/** Loading: skeleton rows, button disabled. */
export const Loading: Story = {
  args: { state: 'loading', recipients: [] },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    await expect(within(dialog).getAllByTestId('recipient-skeleton')).toHaveLength(4);
    await expect(within(dialog).getByRole('status', { name: 'Cargando destinatarios' })).toHaveAttribute('aria-busy', 'true');
    await expect(confirmButton(dialog)).toBeDisabled();
  },
};

/** Error: a message and "Reintentar". */
export const ErrorState: Story = {
  name: 'Error',
  args: { state: 'error', recipients: [] },
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openSheet(canvasElement);
    await expect(within(dialog).getByText('No se pudieron cargar los destinatarios.')).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reintentar' }));
    await expect(canvas.getByTestId('retries')).toHaveTextContent('Reintentos: 1');
  },
};

/** By keyboard: arrows move between the rows and choose, Enter on the button confirms. Closing sends and chooses nothing. */
export const ChooseWithKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openSheet(canvasElement);
    const rows = within(dialog).getAllByRole('radio');
    rows[0].focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(rows[1]).toHaveFocus();
    await expect(rows[1]).toHaveAttribute('aria-checked', 'true');
    await expect(confirmButton(dialog)).toBeEnabled();
    await userEvent.keyboard(' ');
    await expect(rows[1]).toHaveAttribute('aria-checked', 'true');
    confirmButton(dialog).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByTestId('confirmed')).toHaveTextContent('Escribir a: s1 / olga');
  },
};

/** Closing by Cerrar, the backdrop or Escape confirms nothing, sends nothing, and returns focus to the button that opened the sheet. */
export const CloseKeepsNothing: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, trigger, dialog } = await openSheet(canvasElement);
    await userEvent.click(within(dialog).getAllByRole('radio')[0]);
    dialog.click();
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(trigger).toHaveFocus();
    await expect(canvas.getByTestId('confirmed')).toHaveTextContent('Escribir a: nadie');
    await expect(canvas.getByTestId('status')).toHaveTextContent('Enviado: 0');

    const second = await openSheet(canvasElement);
    // The choice does not survive closing.
    await expect(confirmButton(second.dialog)).toBeDisabled();
    await userEvent.click(within(second.dialog).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());

    const third = await openSheet(canvasElement);
    cancelDialog(third.dialog);
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByTestId('confirmed')).toHaveTextContent('Escribir a: nadie');
    await expect(canvas.getByTestId('status')).toHaveTextContent('Enviado: 0');
  },
};

/** Long names wrap to a second line and are never cut. */
export const LongName: Story = {
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    const row = within(dialog).getByRole('radio', { name: /^Olga Núñez de la Vega Fernández/ });
    await expect(row).toBeVisible();
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  },
};

/** 200 % text. */
export const LargeText: Story = {
  args: { largeText: true, preChosen: 'olga' },
  play: async ({ canvasElement }) => {
    const { dialog } = await openSheet(canvasElement);
    await expect(within(dialog).getAllByRole('radio')).toHaveLength(3);
    await expect(confirmButton(dialog)).toBeVisible();
  },
};
