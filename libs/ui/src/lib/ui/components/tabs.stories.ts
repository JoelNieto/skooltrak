import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { Badge } from './badge';
import { Card, CardBody } from './card';
import { UiTab, UiTabContent, UiTabCount, UiTabList, UiTabListVariant, UiTabPanel, UiTabs } from './tabs';

type TabsArgs = { variant: UiTabListVariant; selectionMode: 'follow' | 'explicit' };

const meta: Meta<TabsArgs> = {
  title: 'Primitives/Tabs',
  component: UiTabList,
  decorators: [
    moduleMetadata({ imports: [UiTabs, UiTabList, UiTab, UiTabPanel, UiTabContent, UiTabCount, Badge, Card, CardBody] }),
  ],
  argTypes: {
    variant: { control: 'inline-radio', options: ['box', 'line', 'pill'] },
    selectionMode: { control: 'inline-radio', options: ['follow', 'explicit'] },
  },
  args: { variant: 'box', selectionMode: 'follow' },
  render: (args) => ({
    props: { ...args, tab: 'grades' },
    template: `
      <div uiTabs class="flex max-w-2xl flex-col gap-4">
        <div uiTabList [(selectedTab)]="tab" [variant]="variant" [selectionMode]="selectionMode" aria-label="Secciones del curso">
          <button uiTab value="grades">Calificaciones</button>
          <button uiTab value="attendance">Asistencia</button>
          <button uiTab value="files">Archivos <span uiBadge size="sm">3</span></button>
          <button uiTab value="weights" disabled>Ponderación</button>
        </div>
        <div uiTabPanel value="grades">
          <ng-template uiTabContent>
            <div uiCard><div uiCardBody><p class="text-ink">Promedio del curso: 4.2</p></div></div>
          </ng-template>
        </div>
        <div uiTabPanel value="attendance">
          <ng-template uiTabContent>
            <div uiCard><div uiCardBody><p class="text-ink">Asistencia de la semana: 96 %</p></div></div>
          </ng-template>
        </div>
        <div uiTabPanel value="files">
          <ng-template uiTabContent>
            <div uiCard><div uiCardBody><p class="text-ink">Guía de lectura.pdf · Rúbrica.docx · Mapa.png</p></div></div>
          </ng-template>
        </div>
        <div uiTabPanel value="weights">
          <ng-template uiTabContent><p>Ponderación</p></ng-template>
        </div>
      </div>
    `,
  }),
};

export default meta;
type Story = StoryObj<TabsArgs>;

/** Pill segmented control: a page's few main sections. */
export const Box: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('tab', { name: /Archivos/ }));
    await expect(canvas.getByRole('tab', { name: /Archivos/ })).toHaveAttribute('aria-selected', 'true');
    await expect(canvas.getByText(/Guía de lectura/)).toBeVisible();
  },
};

/** Underline: longer rows of tabs, or tabs inside a card. */
export const Line: Story = { args: { variant: 'line' } };

/** `fill`: a narrow list's filter on one row, counts inline in the label (COM-006 FR .6). */
export const FillWithInlineCounts: Story = {
  args: { variant: 'pill' },
  render: () => ({
    template: `
      <div class="w-72" uiTabs>
        <div uiTabList variant="pill" fill selectedTab="unread" aria-label="Filtrar conversaciones">
          <button uiTab value="all"><span class="truncate">Todas · 3</span></button>
          <button uiTab value="unread"><span class="truncate">Sin leer · 2</span></button>
          <button uiTab value="toAnswer"><span class="truncate">Por responder · 1</span></button>
        </div>
      </div>
    `,
  }),
};

/** Pill filter with a count per tab (COM-005 FR .11): no panels, the page shows the list for the selected value. */
export const PillWithCounts: Story = {
  args: { variant: 'pill' },
  render: (args) => ({
    props: { ...args, filter: 'all' },
    template: `
      <div uiTabs>
        <div uiTabList [(selectedTab)]="filter" variant="pill" aria-label="Filtrar canales">
          <button uiTab value="all">Todos <span uiTabCount>6</span></button>
          <button uiTab value="toAnswer">Por responder <span uiTabCount tone="new">5</span></button>
          <button uiTab value="unconfirmed">Falta confirmar <span uiTabCount>2</span></button>
          <button uiTab value="archived">Archivados <span uiTabCount>4</span></button>
        </div>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('tab', { name: /Archivados/ }));
    await expect(canvas.getByRole('tab', { name: 'Archivados 4' })).toHaveAttribute('aria-selected', 'true');
  },
};
