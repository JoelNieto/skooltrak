import { Modal, Toast, UI_LANGUAGE } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FormatLanguage, formatsFor } from '@/shared';
import Subjects from '../admin/pages/subjects';
import { dayLabel, describeRange, weekDays } from '../groups/schedule-grid';
import { atTime, clockRange, fileSize, isoDayIn, sentence, theTime, todayWord } from './formatting';

const es = formatsFor('es');
const en = formatsFor('en');
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('web formatting helpers @FR-LOC-001.7', () => {
  it('writes a time inside a Spanish sentence, with "la" for one o\'clock', () => {
    expect(plain(atTime(es, '08:40'))).toBe('a las 8:40 a. m.');
    expect(plain(atTime(es, '13:00'))).toBe('a la 1:00 p. m.');
    expect(plain(theTime(es, '12:35'))).toBe('las 12:35 p. m.');
  });

  it('ends a sentence once when the time already ends in a period', () => {
    expect(sentence('a las 9:00 a. m.')).toBe('a las 9:00 a. m.');
    expect(sentence('a las 9:00 AM')).toBe('a las 9:00 AM.');
  });

  it('names the half of the day once in a narrow range that stays in it', () => {
    expect([plain(clockRange(es, '07:00', '07:45')), plain(clockRange(en, '07:00', '07:45'))]).toEqual([
      '7:00–7:45 a. m.',
      '7:00–7:45 AM',
    ]);
    expect(plain(clockRange(es, '11:30', '12:15'))).toBe('11:30 a. m.–12:15 p. m.');
  });

  it('writes file sizes, the word for today and an ISO key', () => {
    expect([fileSize(es, 0), fileSize(es, 2.4 * 1024 * 1024), fileSize(en, 340 * 1024)]).toEqual([
      '0 B',
      '2.4 MB',
      '340 KB',
    ]);
    expect([todayWord(es), todayWord(en)]).toEqual(['Hoy', 'Today']);
    expect(isoDayIn(new Date('2026-12-28T02:00:00Z'), 'America/Panama')).toBe('2026-12-27');
  });

  it('names the weekdays of the schedule in both languages', () => {
    expect(weekDays(es).map((d) => d.label)).toEqual([
      'Lunes',
      'Martes',
      'Miércoles',
      'Jueves',
      'Viernes',
      'Sábado',
      'Domingo',
    ]);
    expect(weekDays(es).map((d) => d.chip)).toEqual(['L', 'M', 'X', 'J', 'V', 'S', 'D']);
    expect(weekDays(en).map((d) => d.short)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(weekDays(en).map((d) => d.chip)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect([dayLabel(es, 'THURSDAY'), dayLabel(en, 'THURSDAY')]).toEqual(['Jueves', 'Thursday']);
    const range = { weekday: 'THURSDAY' as const, startTime: '12:30', endTime: '13:15' };
    expect(plain(describeRange(es, range))).toBe('jueves de 12:30 p. m. a 1:15 p. m.');
    expect(plain(describeRange(en, range))).toBe('Thursday from 12:30 PM to 1:15 PM');
  });

  it('names the months in both languages', () => {
    expect([es.monthName('2024-03-01'), en.monthName('2024-03-01')]).toEqual(['marzo', 'March']);
  });
});

describe('a list follows the language @FR-LOC-001.7', () => {
  it('rewrites its dates es → en → es without a new component', async () => {
    const language = signal<FormatLanguage>('es');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Modal, useValue: { open: vi.fn() } },
        { provide: Toast, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
        { provide: UI_LANGUAGE, useValue: language },
      ],
    });
    const fixture = TestBed.createComponent(Subjects);
    const settle = async () => {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
      fixture.detectChanges();
    };
    await settle();
    TestBed.inject(HttpTestingController)
      .expectOne((r) => r.url === '/api/v1/subjects')
      .flush({
        data: [{ id: 's1', name: 'Álgebra', code: null, area: null, icon: null, updatedAt: '2026-12-04T15:00:00Z' }],
        meta: { total: 1 },
      });
    await settle();
    const cells = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(cells()).toContain('4 dic 2026');
    language.set('en');
    await settle();
    expect(cells()).toContain('Dec 4, 2026');
    language.set('es');
    await settle();
    expect(cells()).toContain('4 dic 2026');
  });
});
