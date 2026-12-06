import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { AttentionRow } from './attention-row';
import { Button } from './button';
import { Meter } from './meter';

const meta: Meta<AttentionRow> = {
  title: 'Primitives/AttentionRow',
  component: AttentionRow,
  decorators: [moduleMetadata({ imports: [AttentionRow, Button, Meter] })],
  argTypes: { tone: { control: 'inline-radio', options: ['neutral', 'warning', 'danger'] } },
  args: {
    tone: 'danger',
    icon: 'receipt',
    title: '3 cargos vencidos',
    detail: 'USD 450 sin cobrar, de 3 familias.',
    tag: 'Vencidos',
  },
  render: (args) => ({
    props: args,
    template: `
      <ul class="max-w-3xl rounded-box border border-line bg-surface-1">
        <li uiAttentionRow [tone]="tone" [icon]="icon" [title]="title" [detail]="detail" [tag]="tag">
          <a slot="action" uiButton variant="secondary" size="sm" href="#">Ver cuentas</a>
        </li>
      </ul>`,
  }),
  parameters: {
    docs: {
      description: {
        component:
          'A row of a "what needs you" list: status icon, sentence, detail, tag in words and one action. The tone tints the icon and the tag; the tag always says it in words.',
      },
    },
  },
};
export default meta;
type Story = StoryObj<AttentionRow>;

export const Overdue: Story = {};
export const Pending: Story = { args: { tone: 'warning', icon: 'clipboard-check', title: '4 clases sin asistencia', detail: 'La primera empezó a las 9:40.', tag: 'Desde 9:40' } };
export const Neutral: Story = { args: { tone: 'neutral', icon: 'user-check', title: '2 solicitudes de ingreso', detail: '1 docente y 1 acudiente.', tag: 'Hace 4 días' } };

export const WithMeter: Story = {
  render: () => ({
    template: `
      <ul class="max-w-3xl rounded-box border border-line bg-surface-1">
        <li uiAttentionRow tone="warning" icon="flag" title="El Periodo 2 cierra en 10 días" detail="31 de 36 cursos tienen sus notas completas." tag="Cierra 17 dic">
          <ui-meter class="max-w-80" [value]="31" [max]="36" label="31 de 36 cursos completos" [showLabel]="false" tone="warning" />
          <a slot="action" uiButton variant="secondary" size="sm" href="#">Ver los 5 cursos</a>
        </li>
      </ul>`,
  }),
};
