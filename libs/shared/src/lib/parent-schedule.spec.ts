import { isCurrentSlot, scheduleDays, startDay, timeRangeText } from './parent-schedule';

describe('parent schedule helpers (FR-MOB-003.8)', () => {
  it('shows Monday to Friday, and the weekend only when it has classes', () => {
    expect(scheduleDays([{ weekday: 'MONDAY' }])).toEqual(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']);
    expect(scheduleDays([{ weekday: 'SATURDAY' }])).toEqual([
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
    ]);
  });

  it('opens on today when it is a school day, else on Monday', () => {
    const week = scheduleDays([]);
    expect(startDay(week, 'WEDNESDAY')).toBe('WEDNESDAY');
    expect(startDay(week, 'SUNDAY')).toBe('MONDAY');
  });

  it('knows the class under way at the school’s time', () => {
    const slot = { weekday: 'MONDAY' as const, startTime: '07:00', endTime: '07:45' };
    expect(isCurrentSlot(slot, { weekday: 'MONDAY', time: '07:00' })).toBe(true);
    expect(isCurrentSlot(slot, { weekday: 'MONDAY', time: '07:45' })).toBe(false);
    expect(isCurrentSlot(slot, { weekday: 'TUESDAY', time: '07:10' })).toBe(false);
  });

  it('writes the time range', () => {
    expect(timeRangeText({ startTime: '07:00', endTime: '13:15' })).toBe('7:00\u00a0a.\u00a0m. – 1:15\u00a0p.\u00a0m.');
  });
});
