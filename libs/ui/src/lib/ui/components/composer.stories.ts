import { signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Composer } from './composer';
import { MentionOption, MentionSource } from './mention-option';

const ALL: MentionOption[] = [
  { id: '1', insertText: 'MAT7-12', label: 'MAT7-12', description: 'Guía 4: fracciones', meta: 'Matemáticas 7°' },
  { id: '2', insertText: 'MAT7-13', label: 'MAT7-13', description: 'Taller 5', meta: 'Matemáticas 7°' },
  { id: '3', insertText: 'LEN7-3', label: 'LEN7-3', description: 'Lectura: El principito', meta: 'Lenguaje 7°' },
];

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** A fake `MentionSource`: filters a fixed list, as an app's data access would. */
function fakeSource(): MentionSource {
  const shown = signal<readonly MentionOption[]>([]);
  return {
    options: shown,
    loading: signal(false),
    hint: 'Escribe # para mencionar una asignación',
    emptyText: 'Sin asignaciones que coincidan',
    search: (query) => {
      const q = fold(query ?? '');
      shown.set(ALL.filter((o) => fold(o.label).startsWith(q) || fold(o.description ?? '').includes(q)));
    },
  };
}

const FORMATTED = '**Gira** de estudio el viernes\nTraer:\n- *autorización* firmada\n- almuerzo\n1. Salida 7:00 a. m.\n2. Regreso 3:00 p. m.\nMás información en [la guía](https://colegio.edu/gira).';

const meta: Meta<Composer> = {
  title: 'Patterns/Composer',
  component: Composer,
  decorators: [moduleMetadata({ imports: [Composer] })],
  argTypes: {
    size: { control: 'inline-radio', options: ['post', 'reply'] },
    audienceNote: { control: 'text' },
    value: { control: 'text' },
    confirm: { control: 'boolean' },
    busy: { control: 'boolean' },
    error: { control: 'text' },
    disabled: { control: 'boolean' },
    maxLength: { control: 'number' },
    reach: { control: 'text' },
    placeholder: { control: 'text' },
    initials: { control: 'text' },
  },
  args: {
    size: 'post',
    label: 'Mensaje',
    placeholder: 'Escribe un aviso para 6.° A…',
    initials: 'MG',
    value: '',
    confirm: false,
    busy: false,
    error: null,
    disabled: false,
    maxLength: 10_000,
    reach: null,
    audienceNote: null,
  },
  render: (args) => ({
    props: { ...args, mentions: args['mentions'] },
    template: `
      <div class="max-w-2xl pb-64">
        <lib-composer
          [size]="size" [label]="label" [placeholder]="placeholder" [initials]="initials"
          [(value)]="value" [(confirm)]="confirm" [busy]="busy" [error]="error" [disabled]="disabled"
          [maxLength]="maxLength" [reach]="reach" [mentions]="mentions" [audienceNote]="audienceNote"
        />
      </div>`,
  }),
  parameters: {
    docs: {
      description: {
        component: [
          '`lib-composer` writes a channel post (COM-005 S02): bold, italic, lists, links and `#` assignment suggestions,',
          'stored as the plain text `lib-message-text` reads (`**Gira**\\n- uno\\n- dos`). At rest it is one line; it expands',
          'on focus and while it holds a draft. The composer never clears itself: the parent sets `value` to `\'\'` once the',
          'server saved, so a failure keeps the draft. Ctrl/⌘ + Enter publishes. A footer slot (`composerFooterExtra`)',
          'sits left of *Publicar*. `size="reply"` (COM-005 S03) is the box of replies, direct messages and the inbox: a padded wrapper (10 / 16 / 16, a hairline above it when something sits above) holding a round *Aa* button, a pill that grows to 6 lines and a round *Enviar*, 44 px each. The wrapper owns its padding: callers pass no padding or border classes. Enter sends on desktop; on touch only the button sends.',
        ].join('\n'),
      },
    },
  },
};

export default meta;
type Story = StoryObj<Composer>;

/** One line: initials and the placeholder. Press the box to expand it. */
export const AtRest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('textbox', { name: 'Mensaje' })).toBeVisible();
    await expect(canvas.queryByRole('toolbar')).toBeNull();
  },
};

/** Expanded with a formatted draft: toolbar, switch, shortcut hint and Publicar. */
export const Writing: Story = {
  args: { value: FORMATTED, reach: 'Llega a 31 estudiantes y 54 acudientes' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('toolbar')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Publicar' })).toBeEnabled();
  },
};

/** *Vista previa*: the draft as members will read it. */
export const Preview: Story = {
  args: { value: FORMATTED, reach: 'Llega a 31 estudiantes y 54 acudientes' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Vista previa' }));
    await expect(canvas.getByRole('region', { name: 'Vista previa del mensaje' })).toBeVisible();
  },
};

/** Publishing: the button spins, nothing can be sent twice, the draft stays. */
export const Sending: Story = {
  args: { value: '**Gira** el viernes\n- autorización firmada', confirm: true, busy: true, reach: 'Llega a 58 estudiantes' },
};

/** Publishing failed: the draft and the switch are unchanged; the error shows above the footer. */
export const WithError: Story = {
  args: {
    value: '**Gira** el viernes',
    confirm: true,
    error: 'No se pudo publicar. Revisa tu conexión e inténtalo de nuevo.',
    reach: 'Llega a 31 estudiantes y 54 acudientes',
  },
};

export const Disabled: Story = {
  args: { disabled: true, value: 'Este canal está archivado.' },
};

/** Past the limit: the counter turns to a warning and *Publicar* is disabled. */
export const OverLimit: Story = {
  args: { value: 'Un aviso demasiado largo para este canal de pruebas.', maxLength: 30 },
};

/** `#` (or the *Asignación* button) opens the suggestions under the caret. */
export const WithSuggestions: Story = {
  args: { mentions: fakeSource() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvasElement.querySelector('[role=textbox]') as HTMLElement);
    await userEvent.type(canvasElement.querySelector('[role=textbox], [role=combobox]') as HTMLElement, 'Para el viernes #');
    await waitFor(() => expect(within(document.body).getAllByRole('option').length).toBeGreaterThan(0));
    await expect(canvas.getByRole('button', { name: 'Asignación' })).toBeVisible();
  },
};

/** The channel's audience, worded by the app (BR-COM-005.4). */
export const WithReach: Story = {
  args: { value: 'Reunión de padres el jueves.', reach: 'Llega a 31 estudiantes y 54 acudientes' },
};

/** The app's extra choices sit left of *Publicar* (MOB-002-S02 puts urgency here). */
export const FooterSlot: Story = {
  args: { value: 'Reunión de padres el jueves.', reach: 'Llega a 58 estudiantes' },
  render: (args) => ({
    props: args,
    template: `
      <div class="max-w-2xl">
        <lib-composer [initials]="initials" [placeholder]="placeholder" [(value)]="value" [reach]="reach">
          <span composerFooterExtra class="text-sm text-ink-muted">Urgencia: normal</span>
        </lib-composer>
      </div>`,
  }),
};

const REPLY = { size: 'reply', label: 'Respuesta', placeholder: 'Escribe una respuesta…', maxLength: 5000 } as const;

/** Reply size at rest: one rounded line with *Aa* and *Enviar*. */
export const ReplyAtRest: Story = {
  args: { ...REPLY },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('textbox', { name: 'Respuesta' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Formato' })).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  },
};

/** Reply with a multi-line draft: grows up to 6 lines, then scrolls. */
export const ReplyWriting: Story = {
  args: { ...REPLY, value: 'Gracias por avisar.\nLlevaré la **autorización** mañana.' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Enviar' })).toBeEnabled();
  },
};

/** *Aa* shows the same toolbar above the box. */
export const ReplyToolbarOpen: Story = {
  args: { ...REPLY, value: 'Gracias por avisar.' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Formato' }));
    await expect(await canvas.findByRole('toolbar')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Formato' })).toHaveAttribute('aria-pressed', 'true');
  },
};

export const ReplySending: Story = {
  args: { ...REPLY, value: 'Gracias por avisar.', busy: true },
};

/** The send failed: the draft stays and the error shows under the box. */
export const ReplyWithError: Story = {
  args: { ...REPLY, value: 'Gracias por avisar.', error: 'No se pudo enviar. Inténtalo de nuevo.' },
};

export const ReplyDisabled: Story = {
  args: { ...REPLY, disabled: true },
};

/** FR-COM-005.9: who will see the reply, above the box. */
export const ReplyWithAudienceNote: Story = {
  args: { ...REPLY, audienceNote: 'Tu respuesta solo la ven los docentes del canal' },
};

export const Playground: Story = {};
