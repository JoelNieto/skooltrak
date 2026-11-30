import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CalendarEvent, CalendarRange, MonthCalendar } from './month-calendar';

@Component({
  imports: [MonthCalendar],
  template: `
    <ui-month-calendar
      [events]="events()"
      [(month)]="month"
      [maxPerDay]="3"
      [selectable]="true"
      (rangeChange)="ranges.push($event)"
      (eventSelect)="selected.push($event)"
    />
  `,
})
class Host {
  readonly month = signal(new Date(2026, 11, 15));
  readonly events = signal<CalendarEvent[]>([]);
  readonly ranges: CalendarRange[] = [];
  readonly selected: CalendarEvent[] = [];
}

const event = (id: string, date: Date, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  date,
  title: `Actividad ${id}`,
  ...extra,
});

async function setup(events: CalendarEvent[] = []) {
  TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.events.set(events);
  fixture.detectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const day = (key: string) => root.querySelector(`[data-day="${key}"]`) as HTMLElement;
  const button = (label: string) =>
    Array.from(root.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === label,
    ) as HTMLButtonElement;
  return { fixture, root, day, button };
}

describe('ui-month-calendar', () => {
  it('lays out whole weeks starting on Monday and titles the month', async () => {
    const { root, day } = await setup();
    // December 2026: Tue 1 … Thu 31 → Mon 30 Nov … Sun 3 Jan, 5 weeks.
    expect(root.querySelectorAll('[data-day]').length).toBe(35);
    expect(day('2026-11-30')).toBeTruthy();
    expect(day('2027-01-03')).toBeTruthy();
    expect(root.querySelector('h2')?.textContent?.trim()).toBe('diciembre 2026');
  });

  it('emits the visible range on render and when the month changes', async () => {
    const { fixture, button } = await setup();
    const host = fixture.componentInstance;
    expect(host.ranges.at(-1)?.start).toEqual(new Date(2026, 10, 30));
    expect(host.ranges.at(-1)?.end.getDate()).toBe(3);

    button('Mes siguiente').click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.month().getMonth()).toBe(0);
    expect(host.ranges.at(-1)?.start).toEqual(new Date(2026, 11, 28));
  });

  it('places events on their day with a visible title', async () => {
    const { day } = await setup([event('1', new Date(2026, 11, 4, 8)), event('2', new Date(2026, 11, 4, 13))]);
    const cell = day('2026-12-04');
    const titles = Array.from(cell.querySelectorAll('li [title]')).map((el) => el.textContent?.trim() ?? '');
    expect(titles.length).toBe(2);
    expect(titles[0]).toContain('Actividad 1');
    expect(titles[1]).toContain('Actividad 2');
    expect(cell.querySelector('button')?.getAttribute('aria-label')).toBe('viernes 4 de diciembre, 2 actividades');
  });

  it('collapses a busy day into "+N más" and opens its agenda', async () => {
    const busy = ['1', '2', '3', '4', '5'].map((id, i) => event(id, new Date(2026, 11, 10, 8 + i)));
    const { fixture, root, day } = await setup(busy);
    const cell = day('2026-12-10');
    expect(cell.querySelectorAll('li [title]').length).toBe(2);
    const more = Array.from(cell.querySelectorAll('button')).find((b) => b.textContent?.includes('más'));
    expect(more?.textContent?.trim()).toBe('+3 más');

    more?.click();
    fixture.detectChanges();
    const agenda = root.querySelector('h3')?.closest('section') as HTMLElement;
    expect(agenda.querySelector('h3')?.textContent?.trim()).toBe('jueves 10 de diciembre');
    expect(agenda.querySelectorAll('li').length).toBe(5);
  });

  it('renders linked events as links and emits the others when selectable', async () => {
    const linked = event('1', new Date(2026, 11, 4, 8), { link: ['/assignments', '1'] });
    const plain = event('2', new Date(2026, 11, 4, 9));
    const { fixture, day } = await setup([linked, plain]);
    const cell = day('2026-12-04');
    expect(cell.querySelector('a')?.getAttribute('href')).toBe('/assignments/1');

    const chip = Array.from(cell.querySelectorAll('li button')).find((b) =>
      b.textContent?.includes('Actividad 2'),
    ) as HTMLButtonElement;
    chip.click();
    expect(fixture.componentInstance.selected).toEqual([plain]);
  });
});
