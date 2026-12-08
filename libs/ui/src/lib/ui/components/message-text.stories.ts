import type { Meta, StoryObj } from '@storybook/angular';
import { MessageText } from './message-text';

const TRIP = '**Gira al Biomuseo**, viernes 12.\nTraer:\n- Permiso firmado\n- B/. 8.00';

const meta: Meta<MessageText> = {
  title: 'Communication/MessageText',
  component: MessageText,
  argTypes: { body: { control: 'text' } },
  args: { body: TRIP, mentions: [], chipClass: '' },
  render: (args) => ({
    props: args,
    template: `<lib-message-text class="max-w-xl text-base" [body]="body" [mentions]="mentions" [chipClass]="chipClass" />`,
  }),
  parameters: {
    docs: {
      description: {
        component:
          'A message body with the COM-005 format subset: **bold**, *italic* (also _italic_), bulleted and numbered lists, and links (https, http, mailto only). Markers count only when paired within a line and touching the text. Built from nodes, never HTML; whitespace and line breaks are kept. Assignment keys the reader can see become chips.',
      },
    },
  },
};
export default meta;
type Story = StoryObj<MessageText>;

/** Bold and a bulleted list: the first acceptance scenario. */
export const BoldAndList: Story = {};

export const Italic: Story = { args: { body: 'Un *recordatorio* y otro _recordatorio_, con ***todo*** junto.' } };

export const NumberedList: Story = { args: { body: 'Pasos:\n1. Firmar el permiso\n2. Traer **B/. 8.00**\n3. Llegar a las 7:30' } };

export const NumberedListFromThree: Story = { args: { body: '3. Tercero\n4. Cuarto' } };

export const NestedFormats: Story = { args: { body: '**Importante: *no* olvidar** el [permiso](https://biomuseo.org/permiso).' } };

export const Links: Story = {
  args: {
    body: 'Más datos en [Biomuseo](https://biomuseo.org), https://example.com/x o escribe a mailto:secretaria@escuela.edu.pa.',
  },
};

/** Not links: other schemes stay as typed. */
export const UnsafeLinksStayText: Story = {
  args: { body: '[Haz clic](javascript:alert(1)) javascript:alert(1) [datos](data:text/html,hola) [relativo](/admin)' },
};

export const LongUnbrokenLink: Story = {
  args: {
    body: 'Mira https://example.com/una/ruta/muy/larga/sin/espacios/que/no/cabe/en/una/sola/linea/de/un/telefono/archivo-con-nombre-larguisimo.pdf?token=abcdefghijklmnopqrstuvwxyz0123456789 y sigue el texto.',
  },
};

export const OnlyPairedMarkersCount: Story = {
  args: { body: '2 * 3 * 4\n\\*no\\* es cursiva\n*hola*\nsnake_case_name\n**sin cerrar' },
};

export const HtmlStaysText: Story = { args: { body: '<b>no soy negrita</b> <img src=x onerror=alert(1)>' } };

/** The chip stands in for the key, even inside bold or a list. */
export const ChipsInsideFormats: Story = {
  args: {
    body: '**Repasen** MAT7-12 para el lunes.\n- **Hacer MAT7-12**\n- Leer la guía',
    mentions: [{ key: 'MAT7-12', assignmentId: 'A1', title: 'Guía 4: fracciones', courseName: 'Matemáticas 7°' }],
  },
};

export const ChipOnAPhone: Story = {
  args: { ...ChipsInsideFormats.args, chipClass: 'min-h-11' },
};

export const WhitespaceKept: Story = { args: { body: 'Línea uno\n\n   con sangría y  espacios\n- lista' } };
