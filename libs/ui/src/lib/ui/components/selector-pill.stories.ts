import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { KIT_ARG_TYPES, KIT_ARGS, PHONE_GLOBALS, PHONE_PARAMETERS, withBrandingAndLargeText } from '../stories/sheet-story-kit';
import { Avatar } from './avatar';
import { SelectorPill } from './selector-pill';

type Args = SelectorPill & { branding: string; largeText: boolean; name: string; icon: string };

const meta: Meta<Args> = {
  title: 'Primitives/Selector pill',
  component: SelectorPill,
  decorators: [moduleMetadata({ imports: [SelectorPill, Avatar] }), withBrandingAndLargeText],
  argTypes: {
    ...KIT_ARG_TYPES,
    label: { control: 'text' },
    dot: { control: 'boolean' },
    dotLabel: { control: 'text' },
    name: { control: 'text', description: 'Nombre del avatar' },
    icon: { control: 'select', options: ['', 'users', 'user', 'school'] },
  },
  args: { label: 'Sofía', dot: false, dotLabel: 'con novedades', name: 'Sofía Herrera', icon: '', ...KIT_ARGS },
  globals: PHONE_GLOBALS,
  parameters: {
    ...PHONE_PARAMETERS,
    docs: {
      description: {
        component:
          'La píldora del encabezado que abre el selector: avatar, hijo actual, chevron y un punto opcional (que también se dice con palabras). Es un botón con nombre accesible.',
      },
    },
  },
  render: (args) => ({
    props: args,
    template: `
      <div class="max-w-xs p-4">
        <ui-selector-pill [label]="label" [dot]="dot" [dotLabel]="dotLabel">
          <ui-avatar uiPillAvatar [name]="name" [icon]="icon || undefined" [color]="'teal'" [size]="32" />
        </ui-selector-pill>
      </div>`,
  }),
};

export default meta;
type Story = StoryObj<Args>;

export const Child: Story = {};

export const AllChildren: Story = {
  name: 'Todos los hijos',
  args: { label: 'Todos los hijos', icon: 'users', name: '' },
};

export const WithDot: Story = {
  args: { dot: true, dotLabel: 'hay alertas en otros hijos' },
};

export const LongName: Story = {
  args: { label: 'María de los Ángeles Fernández de la Vega', name: 'María de los Ángeles Fernández' },
};
