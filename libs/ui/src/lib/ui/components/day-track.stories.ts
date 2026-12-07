import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { DayTrack, DayTrackBlock } from './day-track';

const DAY: DayTrackBlock[] = [
  { start: '07:00', end: '07:45', kind: 'class', status: 'done', label: 'Bloque 1' },
  { start: '07:45', end: '08:30', kind: 'class', status: 'done', label: 'Bloque 2' },
  { start: '08:30', end: '09:15', kind: 'class', status: 'done', label: 'Bloque 3' },
  { start: '09:15', end: '09:40', kind: 'break', status: 'done', label: 'Recreo' },
  { start: '09:40', end: '10:25', kind: 'class', status: 'missed', label: 'Bloque 4', missedCount: 2 },
  { start: '10:25', end: '11:10', kind: 'class', status: 'missed', label: 'Bloque 5', missedCount: 2 },
  { start: '11:10', end: '11:55', kind: 'class', status: 'future', label: 'Bloque 6' },
  { start: '11:55', end: '12:35', kind: 'break', status: 'future', label: 'Almuerzo' },
  { start: '12:35', end: '13:20', kind: 'class', status: 'future', label: 'Bloque 7' },
  { start: '13:20', end: '14:00', kind: 'class', status: 'future', label: 'Bloque 8' },
];

/** A teacher's day: their classes by state, everything else bare rail. */
const MINE: DayTrackBlock[] = [
  { start: '07:00', end: '07:45', kind: 'class', status: 'done', label: 'Bloque 1', caption: '7.° A' },
  { start: '07:45', end: '08:30', kind: 'class', status: 'free', label: 'Bloque 2' },
  { start: '08:30', end: '09:15', kind: 'class', status: 'missed', label: 'Bloque 3', caption: '7.° B', missedCount: 1, missedText: 'Sin tomar' },
  { start: '09:15', end: '09:40', kind: 'break', status: 'free', label: 'Recreo' },
  { start: '09:40', end: '10:25', kind: 'class', status: 'free', label: 'Bloque 4' },
  { start: '10:25', end: '11:10', kind: 'class', status: 'done', label: 'Bloque 5', caption: '8.° A' },
  { start: '11:10', end: '11:55', kind: 'class', status: 'free', label: 'Bloque 6' },
  { start: '11:55', end: '12:35', kind: 'break', status: 'free', label: 'Almuerzo' },
  { start: '12:35', end: '13:20', kind: 'class', status: 'upcoming', label: 'Bloque 7', caption: '9.° A' },
  { start: '13:20', end: '14:00', kind: 'class', status: 'free', label: 'Bloque 8' },
];

const meta: Meta<DayTrack> = {
  title: 'Patterns/Day track',
  component: DayTrack,
  decorators: [moduleMetadata({ imports: [DayTrack] })],
  argTypes: { now: { control: 'text' }, compact: { control: 'boolean' } },
  args: { blocks: DAY, now: '10:50', compact: false },
  render: (args) => ({
    props: args,
    template: `<div class="rounded-box border border-line bg-surface-1 p-6"><ui-day-track [blocks]="blocks" [now]="now" [compact]="compact" /></div>`,
  }),
  parameters: {
    docs: {
      description: {
        component:
          'The school day as pill segments sized by minutes, breaks lighter, a Runner Orange marker at the current time. Blocks that started without attendance are warning-filled and say "N sin tomar" in words. Narrow containers show only the first and last time.',
      },
    },
  },
};

export default meta;
type Story = StoryObj<DayTrack>;

export const Playground: Story = {};

export const Compact: Story = {
  args: { compact: true },
  render: (args) => ({
    props: args,
    template: `<div class="max-w-sm rounded-box border border-line bg-surface-1 p-4"><ui-day-track [blocks]="blocks" [now]="now" [compact]="compact" /></div>`,
  }),
};

export const OutsideTheDay: Story = { args: { now: '17:30' } };

/** Blocks that are not the viewer's stay bare rail; a later class is outlined, not filled. */
export const OwnClasses: Story = { args: { blocks: MINE, now: '10:50' } };
