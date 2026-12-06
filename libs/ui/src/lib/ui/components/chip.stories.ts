import { signal } from '@angular/core';
import { moduleMetadata } from '@storybook/angular';
import type { Meta, StoryObj } from '@storybook/angular';
import { Chip, ChipCount } from './chip';

const meta: Meta<Chip> = {
  title: 'Primitives/Chip',
  component: Chip,
  decorators: [moduleMetadata({ imports: [Chip, ChipCount] })],
};

export default meta;
type Story = StoryObj<Chip>;

/** A filter row: one chip pressed at a time. */
export const FilterRow: Story = {
  render: () => {
    const chosen = signal('Todas');
    return {
      props: {
        chosen,
        chips: [
          { label: 'Todas', count: 8 },
          { label: 'Ciencias', count: 2 },
          { label: 'Idiomas', count: 2 },
          { label: 'Humanidades', count: 1 },
          { label: 'Otras', count: 3 },
        ],
      },
      template: `
        <div role="group" aria-label="Filtrar por área" class="flex flex-wrap gap-2">
          @for (chip of chips; track chip.label) {
            <button uiChip [pressed]="chosen() === chip.label" (click)="chosen.set(chip.label)">
              {{ chip.label }} <span uiChipCount>{{ chip.count }}</span>
            </button>
          }
        </div>
      `,
    };
  },
};

/** Compact chips, with a warning tone for the ones that flag something to fix. */
export const SmallWithWarning: Story = {
  render: () => {
    const chosen = signal('');
    return {
      props: { chosen },
      template: `
        <div class="flex flex-wrap justify-between gap-2" style="max-width: 40rem">
          <div role="group" aria-label="Filtrar por área" class="flex flex-wrap gap-2">
            <button uiChip size="sm" [pressed]="!chosen()" (click)="chosen.set('')">Todas <span uiChipCount>8</span></button>
            <button uiChip size="sm" [pressed]="chosen() === 'c'" (click)="chosen.set('c')">Ciencias <span uiChipCount>2</span></button>
          </div>
          <div role="group" aria-label="Necesitan atención" class="flex flex-wrap gap-2">
            <button uiChip size="sm" tone="warning" [pressed]="chosen() === 'w'" (click)="chosen.set(chosen() === 'w' ? '' : 'w')">
              Sin docente <span uiChipCount>3</span>
            </button>
          </div>
        </div>
      `,
    };
  },
};
