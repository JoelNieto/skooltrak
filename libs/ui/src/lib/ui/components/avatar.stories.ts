import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { KIT_ARG_TYPES, KIT_ARGS, PHONE_GLOBALS, PHONE_PARAMETERS, withBrandingAndLargeText } from '../stories/sheet-story-kit';
import { Avatar, CHILD_COLORS } from './avatar';

type Args = Avatar & { branding: string; largeText: boolean };

const PHOTO =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' fill='%23c3cbdd'/><circle cx='24' cy='19' r='9' fill='%23475069'/><path d='M6 48c2-12 10-17 18-17s16 5 18 17z' fill='%23475069'/></svg>";

const meta: Meta<Args> = {
  title: 'Primitives/Avatar',
  component: Avatar,
  decorators: [moduleMetadata({ imports: [Avatar] }), withBrandingAndLargeText],
  argTypes: {
    ...KIT_ARG_TYPES,
    name: { control: 'text' },
    src: { control: 'text' },
    icon: { control: 'text' },
    color: { control: 'select', options: [undefined, ...CHILD_COLORS] },
    size: { control: 'inline-radio', options: [32, 40, 44, 48] },
    shape: { control: 'inline-radio', options: ['circle', 'square'] },
  },
  args: { name: 'Sofía Herrera', color: 'teal', size: 44, shape: 'circle', ...KIT_ARGS },
  globals: PHONE_GLOBALS,
  parameters: {
    ...PHONE_PARAMETERS,
    docs: {
      description: {
        component:
          'Iniciales, foto o icono sobre un color, en círculo o cuadrado redondeado (32, 40, 44, 48). Es decorativo: la fila o el botón que lo contiene lleva el nombre. Los colores siguen el orden de los hijos de la familia.',
      },
    },
  },
  render: (args) => ({
    props: args,
    template: `<div class="p-4"><ui-avatar [name]="name" [src]="src" [icon]="icon" [color]="color" [size]="size" [shape]="shape" /></div>`,
  }),
};

export default meta;
type Story = StoryObj<Args>;

export const Playground: Story = {};

/** The eight colours, in the order the children of a family take them. */
export const InitialsInEachColour: Story = {
  name: 'Initials in each colour',
  render: () => ({
    props: { colors: CHILD_COLORS, sizes: [32, 40, 44, 48] },
    template: `
      <div class="flex flex-col gap-4 p-4">
        <div class="flex flex-wrap gap-3">
          @for (c of colors; track c) { <ui-avatar [name]="'Ana ' + c" [color]="c" [size]="44" /> }
        </div>
        <div class="flex flex-wrap items-end gap-3">
          @for (s of sizes; track s) { <ui-avatar name="Sofía Herrera" color="teal" [size]="s" /> }
        </div>
      </div>`,
  }),
};

export const Photo: Story = {
  args: { src: PHOTO },
};

export const Icon: Story = {
  args: { icon: 'user', color: undefined },
};

/** A school crest: rounded square. */
export const SquareCrest: Story = {
  name: 'Square crest',
  args: { shape: 'square', icon: 'school', name: 'Colegio San Agustín', color: 'indigo' },
};
