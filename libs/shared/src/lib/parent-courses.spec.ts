import { clockText, ParentCourseSlot, scheduleText } from './parent-courses';

const slot = (weekday: ParentCourseSlot['weekday'], startTime: string, location = 'Aula 12'): ParentCourseSlot => ({
  weekday,
  startTime,
  endTime: '09:20',
  location,
});

describe('course schedule text (FR-MOB-003.13)', () => {
  it('writes hours on a 12-hour clock', () => {
    expect(clockText('08:40')).toBe('8:40 a. m.');
    expect(clockText('00:05')).toBe('12:05 a. m.');
    expect(clockText('12:00')).toBe('12:00 p. m.');
    expect(clockText('14:30')).toBe('2:30 p. m.');
  });

  it('joins the days when every slot shares the hour and the room', () => {
    expect(scheduleText([slot('MONDAY', '08:40'), slot('WEDNESDAY', '08:40'), slot('FRIDAY', '08:40')])).toBe(
      'Lun, Mié y Vie · 8:40 a. m. · Aula 12',
    );
    expect(scheduleText([slot('TUESDAY', '10:00', '')])).toBe('Mar · 10:00 a. m.');
  });

  it('lists each slot when the hours differ', () => {
    expect(scheduleText([slot('MONDAY', '08:40'), slot('THURSDAY', '13:00')])).toBe('Lun 8:40 a. m. · Jue 1:00 p. m.');
  });

  it('is empty without slots', () => {
    expect(scheduleText([])).toBe('');
  });
});
