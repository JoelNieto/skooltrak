import type { Meta, StoryObj } from '@storybook/angular';
import { addDays, setHours, setMinutes, startOfToday } from 'date-fns';
import { expect, within } from 'storybook/test';
import { CalendarEvent, MonthCalendar } from './month-calendar';

const at = (dayOffset: number, hour: number, minute = 0, from = startOfToday()) =>
  setMinutes(setHours(addDays(from, dayOffset), hour), minute);

/** A course's month, relative to today so "Hoy" and the today marker always show. */
const courseEvents: CalendarEvent[] = [
  {
    id: '1',
    date: at(0, 8),
    title: 'Taller de fracciones',
    meta: '7° A',
    icon: 'notebook-pen',
    link: ['/assignments', '1'],
  },
  {
    id: '2',
    date: at(0, 13, 30),
    title: 'Quiz: números decimales',
    meta: '7° B',
    icon: 'list-checks',
    link: ['/assignments', '2'],
  },
  {
    id: '3',
    date: at(2, 9),
    title: 'Examen parcial de geometría',
    meta: '7° A',
    icon: 'file-text',
    link: ['/assignments', '3'],
  },
  {
    id: '4',
    date: at(5, 7, 45),
    title: 'Proyecto: maqueta del sistema solar',
    meta: '7° A',
    icon: 'layers',
    link: ['/assignments', '4'],
  },
  {
    id: '5',
    date: at(-3, 10),
    title: 'Ensayo sobre la independencia',
    meta: '7° B',
    icon: 'book-open',
    link: ['/assignments', '5'],
  },
  {
    id: '6',
    date: at(-6, 8),
    title: 'Tarea: ejercicios 4.1 a 4.12',
    meta: '7° A',
    icon: 'notebook-pen',
    link: ['/assignments', '6'],
  },
  {
    id: '7',
    date: at(9, 11),
    title: 'Exposición grupal',
    meta: '7° A',
    icon: 'clipboard-list',
    link: ['/assignments', '7'],
  },
];

/** Several subjects on the same days: course colours, and a busy day that overflows into "+N más". */
const schoolEvents: CalendarEvent[] = [
  { id: 'a', date: at(1, 7, 30), title: 'Matemáticas: taller', color: 'INDIGO', meta: 'Prof. Ríos' },
  { id: 'b', date: at(1, 9), title: 'Ciencias: laboratorio', color: 'TEAL', meta: 'Prof. Castillo' },
  { id: 'c', date: at(1, 10, 30), title: 'Español: lectura', color: 'ROSE', meta: 'Prof. Méndez' },
  { id: 'd', date: at(1, 13), title: 'Inglés: vocabulary quiz', color: 'VIOLET', meta: 'Prof. Barrios' },
  { id: 'e', date: at(1, 14, 15), title: 'Educación física', color: 'GREEN', meta: 'Prof. Núñez' },
  { id: 'f', date: at(3, 8), title: 'Historia: línea de tiempo', color: 'AMBER' },
  { id: 'g', date: at(4, 0), title: 'Día del estudiante', allDay: true, color: 'FUCHSIA', meta: 'Sin clases' },
];

type Args = MonthCalendar & { events: CalendarEvent[] };

const meta: Meta<Args> = {
  title: 'Components/Month calendar',
  component: MonthCalendar,
  parameters: {
    docs: {
      description: {
        component:
          "Month grid plus the selected day's agenda. Pass `events`, listen to `rangeChange` to load the visible weeks, " +
          "and give each event a `link` (or set `selectable` and listen to `eventSelect`). The layout follows the calendar's own width " +
          '(container queries): below 42rem the grid shows dots and the agenda lists the selected day.',
      },
    },
  },
  argTypes: {
    weekStartsOn: { control: 'inline-radio', options: [1, 0] },
    maxPerDay: { control: { type: 'number', min: 1, max: 6 } },
    rangeChange: { action: 'rangeChange' },
    eventSelect: { action: 'eventSelect' },
  },
  args: {
    label: 'Calendario del curso',
    events: courseEvents,
    weekStartsOn: 1,
    maxPerDay: 3,
    loading: false,
    selectable: false,
    emptyLabel: 'Sin asignaciones este mes.',
  },
  render: (args) => ({
    props: args,
    template: `
      <div class="max-w-5xl">
        <ui-month-calendar
          [label]="label"
          [events]="events"
          [weekStartsOn]="weekStartsOn"
          [maxPerDay]="maxPerDay"
          [loading]="loading"
          [selectable]="selectable"
          [emptyLabel]="emptyLabel"
          (rangeChange)="rangeChange($event)"
          (eventSelect)="eventSelect($event)"
        />
      </div>
    `,
  }),
};

export default meta;
type Story = StoryObj<Args>;

/** The course calendar: assignments link to their page. */
export const CourseCalendar: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(canvas.getAllByRole('link', { name: /Taller de fracciones/ })[0]).toBeVisible();
  },
};

/** Course colours, an all-day event, and a day with more events than fit. */
export const SchoolWide: Story = {
  args: { label: 'Calendario escolar', events: schoolEvents, selectable: true },
};

export const Loading: Story = {
  args: { events: [], loading: true },
};

export const Empty: Story = {
  args: { events: [] },
};

/** Week starting on Sunday, as some schools prefer. */
export const SundayFirst: Story = {
  args: { weekStartsOn: 0 },
};

/** Inside a narrow container (e.g. a modal on a phone): dots in the grid, events in the agenda. */
export const Narrow: Story = {
  render: (args) => ({
    props: args,
    template: `
      <div class="max-w-sm">
        <ui-month-calendar [label]="label" [events]="events" [emptyLabel]="emptyLabel" />
      </div>
    `,
  }),
};
