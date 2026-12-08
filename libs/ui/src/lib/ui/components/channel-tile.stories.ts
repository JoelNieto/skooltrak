import { COURSE_COLORS, SUBJECT_ICONS } from '@/shared';
import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { ChannelTile } from './channel-tile';

const meta: Meta<ChannelTile> = {
  title: 'Patterns/Channel tile',
  component: ChannelTile,
  decorators: [moduleMetadata({ imports: [ChannelTile] })],
  argTypes: {
    scope: { control: 'select', options: ['CLASS_GROUP', 'COURSE', 'ASSIGNMENT', 'STUDY_PLAN', 'SCHOOL', 'ORGANIZATION'] },
    courseColor: { control: 'select', options: COURSE_COLORS.map((c) => c.key) },
    courseIcon: { control: 'select', options: SUBJECT_ICONS.map((i) => i.name) },
    compact: { control: 'boolean' },
  },
  args: { scope: 'CLASS_GROUP', targetName: '6.° A', courseColor: 'INDIGO', courseIcon: 'sigma', compact: false },
  parameters: {
    docs: {
      description: {
        component:
          "A channel's level tile (COM-005 BR .7): 44 px, or 36 px `compact`. Courses and assignments use their course's colour and icon; groups are teal, study plans violet, schools and organizations the brand colour, with the target's initials.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<ChannelTile>;

export const Playground: Story = {};

export const Levels: Story = {
  render: () => ({
    template: `
      <div class="flex flex-wrap items-center gap-4">
        <ui-channel-tile scope="CLASS_GROUP" targetName="6.° A" />
        <ui-channel-tile scope="COURSE" courseColor="INDIGO" courseIcon="sigma" />
        <ui-channel-tile scope="ASSIGNMENT" courseColor="AMBER" courseIcon="calculator" />
        <ui-channel-tile scope="STUDY_PLAN" targetName="Primaria" />
        <ui-channel-tile scope="SCHOOL" targetName="Colegio Central" />
        <ui-channel-tile scope="ORGANIZATION" targetName="Red Skooltrak" />
      </div>`,
  }),
};

export const Compact: Story = {
  render: () => ({
    template: `
      <div class="flex flex-wrap items-center gap-3">
        <ui-channel-tile scope="CLASS_GROUP" targetName="6.° A" [compact]="true" />
        <ui-channel-tile scope="COURSE" courseColor="ROSE" courseIcon="flask-conical" [compact]="true" />
        <ui-channel-tile scope="SCHOOL" targetName="Colegio Central" [compact]="true" />
      </div>`,
  }),
};
