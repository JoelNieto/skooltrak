import { Component, signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { Avatar } from './avatar';
import { StepDisclosure, StepState } from './step-disclosure';

/** The three steps of "Nuevo mensaje" as a screen drives them: the owner decides which one is open. */
@Component({
  selector: 'ui-story-steps',
  imports: [StepDisclosure, Avatar],
  template: `
    <div class="grid gap-2 p-4">
      <ui-step-disclosure
        [number]="1"
        title="¿Sobre quién?"
        [state]="state(1)"
        summary="Sofía Herrera"
        (toggled)="open.set(1)"
      >
        <button type="button" class="btn btn-sm" (click)="open.set(2)">Sofía Herrera</button>
      </ui-step-disclosure>
      <ui-step-disclosure
        [number]="2"
        title="¿A quién?"
        [state]="state(2)"
        summary="Tomás Rodríguez"
        (toggled)="open.set(2)"
      >
        <ui-avatar uiStepLead name="Tomás Rodríguez" color="teal" [size]="20" />
        <button type="button" class="btn btn-sm" (click)="open.set(3)">Tomás Rodríguez</button>
      </ui-step-disclosure>
      <ui-step-disclosure [number]="3" title="Mensaje" [state]="state(3)" (toggled)="open.set(3)">
        <textarea class="textarea w-full" aria-label="Mensaje"></textarea>
      </ui-step-disclosure>
    </div>
  `,
})
class Steps {
  protected readonly open = signal(2);
  protected state(n: number): StepState {
    return n === this.open() ? 'open' : n < this.open() ? 'done' : 'disabled';
  }
}

type Args = { number: number; title: string; state: StepState; summary: string };

const meta: Meta<Args> = {
  title: 'Patterns/StepDisclosure',
  component: StepDisclosure,
  decorators: [moduleMetadata({ imports: [StepDisclosure, Steps] })],
  argTypes: {
    state: { control: 'inline-radio', options: ['open', 'done', 'pending', 'disabled'] },
    number: { control: 'number' },
    title: { control: 'text' },
    summary: { control: 'text' },
  },
  args: { number: 2, title: '¿A quién?', state: 'open', summary: 'Tomás Rodríguez' },
  parameters: {
    docs: {
      description: {
        component:
          'Un paso de un formulario que se pliega al completarse: número, título y, ya hecho, un resumen y *Cambiar*. El encabezado es un botón con `aria-expanded` y `aria-controls`; el dueño del formulario controla el estado.',
      },
    },
  },
  render: (args) => ({
    props: args,
    template: `
      <div class="p-4 max-w-xl">
        <ui-step-disclosure [number]="number" [title]="title" [state]="state" [summary]="summary">
          <p class="text-sm text-ink-muted">Contenido del paso.</p>
        </ui-step-disclosure>
      </div>
    `,
  }),
};

export default meta;
type Story = StoryObj<Args>;

export const Open: Story = {
  args: { state: 'open' },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole('button', { name: /¿A quién\?/ });
    await expect(header).toHaveAttribute('aria-expanded', 'true');
  },
};

export const Done: Story = {
  args: { state: 'done' },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole('button', { name: '¿A quién?: Tomás Rodríguez. Cambiar' });
    await expect(header).toHaveAttribute('aria-expanded', 'false');
  },
};

export const Pending: Story = { args: { state: 'pending' } };

export const Disabled: Story = {
  args: { state: 'disabled' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: /¿A quién\?/ })).toBeDisabled();
  },
};

/** Three steps folding as the owner moves on; *Cambiar* reopens the earlier one. */
export const Flow: Story = {
  render: () => ({ template: '<ui-story-steps />' }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Tomás Rodríguez' }));
    await expect(canvas.getByRole('button', { name: /Mensaje/ })).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(canvas.getByRole('button', { name: /¿A quién\?: Tomás Rodríguez/ }));
    await expect(canvas.getByRole('button', { name: /¿A quién\?/ })).toHaveAttribute('aria-expanded', 'true');
  },
};
