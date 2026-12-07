import { Component, input, signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import {
  KIT_ARG_TYPES,
  KIT_ARGS,
  PHONE_GLOBALS,
  PHONE_PARAMETERS,
  withBrandingAndLargeText,
} from '../stories/sheet-story-kit';
import { Avatar } from './avatar';
import { Badge } from './badge';
import { OptionGroup, OptionMode, OptionRow } from './option-row';

type Args = OptionRow & { branding: string; largeText: boolean; count: string; trail: string };

/** Three rows that choose by tap or arrow keys, as a sheet would use them. */
@Component({
  selector: 'ui-story-option-list',
  imports: [OptionGroup, OptionRow, Avatar, Badge],
  template: `
    <div uiOptionGroup aria-label="Hijo" class="bg-surface-0">
      @for (c of children; track c.name; let i = $index) {
        <ui-option-row
          [title]="c.name"
          [subtitle]="c.group"
          [mode]="mode()"
          [selected]="chosen() === c.name"
          (click)="chosen.set(c.name)"
        >
          <ui-avatar uiOptionLead [name]="c.name" [color]="c.color" [size]="44" />
          @if (c.count) {
            <span uiOptionTrail uiBadge tone="new" size="sm">{{ c.count }}</span>
          }
        </ui-option-row>
      }
    </div>
  `,
})
class OptionList {
  readonly mode = input<OptionMode>('radio');
  protected readonly chosen = signal('Sofía Herrera');
  protected readonly children = [
    { name: 'Sofía Herrera', group: '4.° B · Colegio San Agustín', color: 'teal' as const, count: 3 },
    { name: 'Mateo Herrera', group: '1.° A · Colegio San Agustín', color: 'rose' as const, count: 0 },
    { name: 'Lucía Herrera', group: '7.° C · Instituto Bolívar', color: 'violet' as const, count: 0 },
  ];
}

const meta: Meta<Args> = {
  title: 'Primitives/Option row',
  component: OptionRow,
  decorators: [
    moduleMetadata({ imports: [OptionRow, OptionGroup, Avatar, Badge, OptionList] }),
    withBrandingAndLargeText,
  ],
  argTypes: {
    ...KIT_ARG_TYPES,
    title: { control: 'text' },
    subtitle: { control: 'text' },
    detail: { control: 'text' },
    mode: { control: 'inline-radio', options: ['check', 'radio'] },
    selected: { control: 'boolean' },
    disabled: { control: 'boolean' },
    count: { control: 'text', description: 'Contenido del espacio final' },
    trail: { control: 'select', options: ['', 'badge', 'al-dia'] },
  },
  args: {
    title: 'Sofía Herrera',
    subtitle: '4.° B · Colegio San Agustín',
    detail: undefined,
    mode: 'check',
    selected: false,
    disabled: false,
    count: '3',
    trail: '',
    ...KIT_ARGS,
  },
  globals: PHONE_GLOBALS,
  parameters: {
    ...PHONE_PARAMETERS,
    docs: {
      description: {
        component:
          'Fila seleccionable: toda la fila es un botón (mín. 60 px) que un lector de pantalla anuncia como opción de un grupo (`role="radio"`, `aria-checked`). Va dentro de un `uiOptionGroup`, que añade las flechas del teclado.',
      },
    },
  },
  render: (args) => ({
    props: args,
    template: `
      <div uiOptionGroup aria-label="Opciones" class="bg-surface-0">
        <ui-option-row [title]="title" [subtitle]="subtitle" [detail]="detail" [mode]="mode" [selected]="selected" [disabled]="disabled">
          <ui-avatar uiOptionLead [name]="title" color="teal" [size]="44" />
          @if (trail === 'badge') { <span uiOptionTrail uiBadge tone="new" size="sm">{{ count }}</span> }
          @if (trail === 'al-dia') { <span uiOptionTrail uiBadge tone="success" size="sm">Al día</span> }
        </ui-option-row>
      </div>
    `,
  }),
};

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const CheckSelected: Story = {
  args: { mode: 'check', selected: true },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole('radio', { name: /Sofía Herrera/ });
    await expect(row).toHaveAttribute('aria-checked', 'true');
    await expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(60);
  },
};

export const RadioSelected: Story = {
  args: { mode: 'radio', selected: true },
};

export const WithCountBadge: Story = {
  args: { trail: 'badge', count: '3' },
};

export const WithAlDia: Story = {
  name: 'With "Al día"',
  args: { trail: 'al-dia' },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('radio')).toBeDisabled();
  },
};

/** Long names wrap onto two lines and are never cut. */
export const TwoLineName: Story = {
  args: {
    title: 'María de los Ángeles Fernández de la Vega Domínguez',
    subtitle: 'Matemáticas y Física · 10.° A',
    detail: 'Colegio Bilingüe San Agustín de las Mercedes',
    trail: 'badge',
  },
};

/** Choose by tap and by arrow keys, as inside a sheet. */
export const ChooseByTapAndKeyboard: Story = {
  render: (args) => ({ props: args, template: `<ui-story-option-list [mode]="mode" />` }),
  args: { mode: 'radio' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('radio', { name: /Mateo Herrera/ }));
    await expect(canvas.getByRole('radio', { name: /Mateo Herrera/ })).toHaveAttribute('aria-checked', 'true');
    await expect(canvas.getByRole('radio', { name: /Sofía Herrera/ })).toHaveAttribute('aria-checked', 'false');
    await userEvent.keyboard('{ArrowDown}');
    await expect(canvas.getByRole('radio', { name: /Lucía Herrera/ })).toHaveAttribute('aria-checked', 'true');
    await expect(canvas.getByRole('radio', { name: /Lucía Herrera/ })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    await expect(canvas.getByRole('radio', { name: /Sofía Herrera/ })).toHaveAttribute('aria-checked', 'true');
  },
};

export const LargeTextBranded: Story = {
  args: { mode: 'check', selected: true, trail: 'badge', largeText: true, branding: '#0d7a4f' },
};
