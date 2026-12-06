import type { Meta, StoryObj } from '@storybook/angular';
import { UiStatus } from './status';

type StatusArgs = UiStatus & { label: string };

const meta: Meta<StatusArgs> = {
  title: 'Primitives/Status',
  component: UiStatus,
  argTypes: {
    tone: { control: 'inline-radio', options: ['neutral', 'action', 'info', 'success', 'warning', 'danger'] },
    label: { control: 'text' },
  },
  args: { tone: 'success', label: 'Entregado' },
  render: (args) => ({
    props: args,
    template: `<span uiStatus [tone]="tone">{{ label }}</span>`,
  }),
};

export default meta;
type Story = StoryObj<StatusArgs>;

export const Playground: Story = {};

/** A dot plus a word, no fill. For states inside tables; use `uiBadge` for pills elsewhere. */
export const Tones: Story = {
  render: () => ({
    template: `
      <div class="flex flex-wrap items-center gap-6 text-sm">
        <span uiStatus>Inactivo</span>
        <span uiStatus tone="action">Actual</span>
        <span uiStatus tone="info">Revisada</span>
        <span uiStatus tone="success">Entregado</span>
        <span uiStatus tone="warning">Pendiente</span>
        <span uiStatus tone="danger">Vencido</span>
      </div>
    `,
  }),
};
