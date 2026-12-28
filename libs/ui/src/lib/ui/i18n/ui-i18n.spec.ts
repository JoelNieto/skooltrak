import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormatLanguage } from '@/shared';
import { MessageBubble } from '../components/message-bubble';
import { Spinner } from '../components/spinner';
import { UiTableCount } from '../components/table-toolbar';
import { UiTableError, UiTableNoResults } from '../components/table-states';
import { DayTrack, DayTrackBlock } from '../components/day-track';
import { MonthCalendar } from '../components/month-calendar';
import { AppDatePipe, AppMoneyPipe, AppNumberPipe } from '../pipes/format.pipes';
import { TimeAgoPipe } from '../pipes/time-ago.pipe';
import { spanishUiText, UI_LANGUAGE, UI_TEXT, UiTextFn } from './ui-i18n';

/** A few English texts are enough to see where each one comes from. */
const ENGLISH: Partial<Record<Parameters<UiTextFn>[0], string>> = {
  'common.noResults': 'No results',
  'common.retry': 'Try again',
  'common.loading': 'Loading',
  'table.clearFilters': 'Clear filters',
  'table.errorTitle': 'Couldn’t load the information',
  'message.read': 'Read',
  'dayTrack.range': '{{ start }} to {{ end }}',
  'dayTrack.taken': 'attendance taken',
};

@Component({
  imports: [
    AppDatePipe,
    AppMoneyPipe,
    AppNumberPipe,
    DayTrack,
    MessageBubble,
    MonthCalendar,
    Spinner,
    TimeAgoPipe,
    UiTableCount,
    UiTableError,
    UiTableNoResults,
  ],
  template: `
    <table>
      <tbody>
        <tr uiTableNoResults [columns]="2"></tr>
        <tr uiTableError [columns]="2" [retryLabel]="retry()"></tr>
      </tbody>
    </table>
    <ui-table-count [total]="1234" one="row" other="rows" />
    <span uiSpinner class="spinner"></span>
    <lib-message-bubble body="x" chat [mine]="true" [read]="true" />
    <ui-day-track [blocks]="blocks" />
    <ui-month-calendar [month]="month" />
    <p class="date">{{ day | appDate }}</p>
    <p class="time">{{ at | appDate: 'dateTime' : 'UTC' }}</p>
    <p class="number">{{ 4 | appNumber: 1 : 1 }}</p>
    <p class="money">{{ 1250 | appMoney: 'USD' }}</p>
    <p class="ago">{{ day | timeAgo }}</p>
  `,
})
class Host {
  readonly retry = signal<string | undefined>(undefined);
  readonly day = '2025-12-27';
  readonly at = '2026-12-27T08:40:00Z';
  readonly month = new Date(2026, 11, 1);
  readonly blocks: DayTrackBlock[] = [{ start: '13:00', end: '13:45', kind: 'class', status: 'done', label: 'B1' }];
}

async function render(providers: unknown[] = []) {
  TestBed.configureTestingModule({ imports: [Host], providers: providers as never[] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const text = (selector: string) => (root.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return { fixture, root, text };
}

describe('shared component texts (LOC-001)', () => {
  it('are Spanish in an app that provides nothing', async () => {
    const { root, text } = await render();

    expect(text('tr[uiTableNoResults] .ui-table-state-title')).toBe('Sin resultados');
    expect(text('tr[uiTableNoResults] button')).toBe('Limpiar filtros');
    expect(text('tr[uiTableError] button')).toBe('Reintentar');
    expect(text('ui-table-count')).toBe('1,234 rows');
    expect(root.querySelector('.spinner')?.getAttribute('aria-label')).toBe('Cargando');
    expect(text('lib-message-bubble')).toContain('Leído');
    expect(text('ui-day-track ol li')).toBe('B1, 1:00 p. m. a 1:45 p. m., con asistencia');
    expect(text('ui-month-calendar h2')).toBe('diciembre 2026');
    expect([text('.date'), text('.time'), text('.number'), text('.money'), text('.ago')]).toEqual([
      '27 dic 2025',
      '27 dic 2026, 8:40 a. m.',
      '4.0',
      '$1,250.00',
      '27 dic 2025',
    ]);
  });

  it('follow the provided language when it changes, without new inputs', async () => {
    const language = signal<FormatLanguage>('es');
    const t: UiTextFn = (key, params) => {
      if (language() === 'es') return spanishUiText(key, params);
      const english = ENGLISH[key] ?? key;
      return english.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, name) => String(params?.[name] ?? all));
    };
    const { fixture, root, text } = await render([
      { provide: UI_LANGUAGE, useValue: language },
      { provide: UI_TEXT, useValue: t },
    ]);
    expect(text('tr[uiTableNoResults] button')).toBe('Limpiar filtros');
    expect(text('.date')).toBe('27 dic 2025');

    language.set('en');
    await fixture.whenStable();

    expect(text('tr[uiTableNoResults] .ui-table-state-title')).toBe('No results');
    expect(text('tr[uiTableNoResults] button')).toBe('Clear filters');
    expect(text('tr[uiTableError] .ui-table-state-title')).toBe('Couldn’t load the information');
    expect(text('tr[uiTableError] button')).toBe('Try again');
    expect(root.querySelector('.spinner')?.getAttribute('aria-label')).toBe('Loading');
    expect(text('lib-message-bubble')).toContain('Read');
    expect(text('ui-day-track ol li')).toBe('B1, 1:00 PM to 1:45 PM, attendance taken');
    expect(text('ui-month-calendar h2')).toBe('December 2026');
    expect([text('.date'), text('.time'), text('.number'), text('.money'), text('.ago')]).toEqual([
      'Dec 27, 2025',
      'Dec 27, 2026, 8:40 AM',
      '4.0',
      '$1,250.00',
      'Dec 27, 2025',
    ]);

    // A text the caller passes wins over the shared one.
    fixture.componentInstance.retry.set('Reload grades');
    await fixture.whenStable();
    expect(text('tr[uiTableError] button')).toBe('Reload grades');
  });

  it('puts values in once, so a value that looks like a placeholder stays', () => {
    expect(spanishUiText('table.removeFilter', { label: '{{ label }}' })).toBe('Quitar filtro: {{ label }}');
  });
});
