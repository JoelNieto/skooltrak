import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { Avatar } from './avatar';
import { AvatarStack } from './avatar-stack';
import { Badge } from './badge';
import { Icon } from './icon';
import { PersonRow } from './person-row';

const meta: Meta<PersonRow> = {
  title: 'Patterns/PersonRow',
  component: PersonRow,
  decorators: [moduleMetadata({ imports: [PersonRow, Avatar, AvatarStack, Badge, Icon] })],
  args: {
    name: 'Marta Herrera',
    subtitle: null,
    detail: 'Sobre Sofía Herrera',
    preview: 'Gracias, profe. Mañana la llevo al control.',
    time: '10:30',
    unread: 0,
    awaiting: false,
    selected: false,
  },
  render: (args) => ({
    props: args,
    template: `
      <ul class="w-80 rounded-lg border border-line bg-surface-1 p-2">
        <li>
          <a uiPersonRow href="#" [name]="name" [subtitle]="subtitle" [detail]="detail" [preview]="preview" [time]="time" [unread]="unread" [awaiting]="awaiting" [selected]="selected">
            <ui-avatar-stack>
              <ui-avatar name="Marta Herrera" color="teal" [size]="40" />
              <ui-avatar corner name="Sofía Herrera" color="rose" [size]="20" />
            </ui-avatar-stack>
          </a>
        </li>
      </ul>`,
  }),
  parameters: {
    docs: {
      description: {
        component:
          'A row of a people list: avatar (or avatar with a student on its corner), name, subtitle, detail, last message, time and unread count. The host is the caller\'s own link or button; the open row carries aria-current.',
      },
    },
  },
};
export default meta;
type Story = StoryObj<PersonRow>;

export const WithCornerAvatar: Story = {};
export const Unread: Story = { args: { unread: 3, time: 'Ayer' } };
export const Awaiting: Story = { args: { unread: 0, awaiting: true, time: 'lun' } };
export const Selected: Story = { args: { selected: true } };
export const LongNames: Story = {
  args: {
    name: 'María de los Ángeles Fernández-Villalobos de la Torre',
    detail: 'Sobre Juan Sebastián Fernández-Villalobos Rodríguez',
    preview: 'Un mensaje muy largo que no cabe en una línea y se corta con puntos suspensivos al final del renglón.',
    unread: 12,
  },
};

export const SchoolCrest: Story = {
  render: () => ({
    template: `
      <ul class="w-80 rounded-lg border border-line bg-surface-1 p-2">
        <li>
          <a uiPersonRow href="#" name="Colegio San Agustín" subtitle="Constancia de estudios · Documentos" detail="Sobre Sofía Herrera" preview="Ya está lista, puede recogerla." time="Lun" [unread]="1">
            <ui-avatar-stack>
              <ui-avatar name="Colegio San Agustín" shape="square" color="indigo" [size]="40" />
              <ui-avatar corner name="Sofía Herrera" color="rose" [size]="20" />
            </ui-avatar-stack>
            <ui-icon slot="accessory" name="school" />
            <span slot="status" uiBadge size="sm" tone="info">En curso</span>
          </a>
        </li>
      </ul>`,
  }),
};

export const States: Story = {
  render: () => ({
    template: `
      <ul class="grid w-80 gap-1 rounded-lg border border-line bg-surface-1 p-2">
        <li><a uiPersonRow href="#" name="Marta Herrera" detail="Sobre Sofía Herrera" preview="Hola" time="10:30"><ui-avatar name="Marta Herrera" color="teal" /></a></li>
        <li><a uiPersonRow href="#" name="Luis Pérez" detail="Sobre Ana Pérez" preview="Recibido" time="Ayer" [unread]="2"><ui-avatar name="Luis Pérez" color="amber" /></a></li>
        <li><a uiPersonRow href="#" name="Rosa Díaz" detail="Sobre Beto Díaz" preview="Gracias" time="Lun" [selected]="true"><ui-avatar name="Rosa Díaz" color="violet" /></a></li>
      </ul>`,
  }),
};
