import { clockText, ParentCourseSlot, scheduleText } from './parent-courses';

const slot = (weekday: ParentCourseSlot['weekday'], startTime: string, location = 'Aula 12'): ParentCourseSlot => ({
  weekday,
  startTime,
  endTime: '09:20',
  location,
});

describe('course schedule text (FR-MOB-003.13)', () => {
  it('writes hours on a 12-hour clock', () => {
    expect(clockText('08:40')).toBe('8:40\u00a0a.\u00a0m.');
    expect(clockText('00:05')).toBe('12:05\u00a0a.\u00a0m.');
    expect(clockText('12:00')).toBe('12:00\u00a0p.\u00a0m.');
    expect(clockText('14:30')).toBe('2:30\u00a0p.\u00a0m.');
  });

  it('never breaks a time: no plain space inside it', () => {
    for (const time of ['00:05', '08:40', '12:00', '23:30']) expect(clockText(time)).not.toContain(' ');
  });

  it('joins the days when every slot shares the hour and the room', () => {
    expect(scheduleText([slot('MONDAY', '08:40'), slot('WEDNESDAY', '08:40'), slot('FRIDAY', '08:40')])).toBe(
      'Lun, Mié y Vie · 8:40\u00a0a.\u00a0m. · Aula 12',
    );
    expect(scheduleText([slot('TUESDAY', '10:00', '')])).toBe('Mar · 10:00\u00a0a.\u00a0m.');
  });

  it('lists each slot when the hours differ', () => {
    expect(scheduleText([slot('MONDAY', '08:40'), slot('THURSDAY', '13:00')])).toBe('Lun 8:40\u00a0a.\u00a0m. · Jue 1:00\u00a0p.\u00a0m.');
  });

  it('groups hours by the days they share, and collapses runs of days', () => {
    const everyDay = (['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const).flatMap((d) => [
      slot(d, '00:00', 'Aula 7'),
      slot(d, '23:30', 'Aula 7'),
    ]);
    expect(scheduleText(everyDay)).toBe('Lun a Dom · 12:00\u00a0a.\u00a0m. y 11:30\u00a0p.\u00a0m. · Aula 7');
    expect(scheduleText([slot('MONDAY', '07:00'), slot('TUESDAY', '07:00'), slot('WEDNESDAY', '07:00'), slot('FRIDAY', '07:00')])).toBe(
      'Lun a Mié y Vie · 7:00\u00a0a.\u00a0m. · Aula 12',
    );
    expect(
      scheduleText([slot('MONDAY', '07:00'), slot('WEDNESDAY', '07:00'), slot('TUESDAY', '10:00'), slot('THURSDAY', '10:00')]),
    ).toBe('Lun y Mié 7:00\u00a0a.\u00a0m. · Mar y Jue 10:00\u00a0a.\u00a0m.');
  });

  it('shows at most three groups', () => {
    expect(
      scheduleText([slot('MONDAY', '07:00'), slot('TUESDAY', '08:00'), slot('WEDNESDAY', '09:00'), slot('THURSDAY', '10:00')]),
    ).toBe('Lun 7:00\u00a0a.\u00a0m. · Mar 8:00\u00a0a.\u00a0m. · Mié 9:00\u00a0a.\u00a0m. · …');
  });

  it('is empty without slots', () => {
    expect(scheduleText([])).toBe('');
  });
});
