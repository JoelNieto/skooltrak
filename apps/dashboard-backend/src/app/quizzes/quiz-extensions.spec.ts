import {
  deadlineOf,
  isClosedForEveryone,
  isExtended,
  nextNumber,
  openExtension,
  ownClosing,
  ownLimit,
  pendingExtension,
} from './quiz-extensions';

const at = (time: string) => new Date(`2027-01-10T${time}Z`);
const GROUP = at('15:00:00');
const own = (closesAt: Date | null, extraMinutes = 0) => ({ closesAt, extraMinutes });

describe('the rules of a student’s own times (ACA-004-S09) @FR-ACA-004.22', () => {
  it('closes at the later of the group’s closing and their own', () => {
    expect(ownClosing(GROUP)).toEqual(GROUP);
    expect(ownClosing(GROUP, own(null, 5))).toEqual(GROUP);
    expect(ownClosing(GROUP, own(at('16:00:00')))).toEqual(at('16:00:00'));
    expect(ownClosing(GROUP, own(at('14:00:00')))).toEqual(GROUP);
  });

  it('adds the extra minutes to the limit, and to nothing without one', () => {
    expect(ownLimit(20)).toBe(20);
    expect(ownLimit(20, own(null, 10))).toBe(30);
    expect(ownLimit(null, own(null, 10))).toBeNull();
  });

  it('ends an attempt at the earliest of its own limit and closing @BR-ACA-004.8', () => {
    const start = at('14:50:00');
    expect(deadlineOf(start, 20, GROUP)).toEqual(GROUP);
    expect(deadlineOf(start, 5, GROUP)).toEqual(at('14:55:00'));
    expect(deadlineOf(start, 20, GROUP, own(at('16:00:00')))).toEqual(at('15:10:00'));
    expect(deadlineOf(start, 20, GROUP, own(at('16:00:00'), 100))).toEqual(at('16:00:00'));
    expect(deadlineOf(start, null, GROUP, own(at('16:00:00')))).toEqual(at('16:00:00'));
  });

  it('tells whether the times are their own', () => {
    expect(isExtended(20, GROUP)).toBe(false);
    expect(isExtended(20, GROUP, own(null, 1))).toBe(true);
    expect(isExtended(null, GROUP, own(null, 1))).toBe(false);
    expect(isExtended(null, GROUP, own(at('15:01:00')))).toBe(true);
    // The group's closing was moved past it.
    expect(isExtended(null, GROUP, own(at('14:00:00')))).toBe(false);
  });

  it('is for the attempt in progress, or else the next', () => {
    expect(nextNumber(undefined)).toBe(1);
    expect(nextNumber({ number: 1, submittedAt: null })).toBe(1);
    expect(nextNumber({ number: 2, submittedAt: GROUP })).toBe(3);
  });

  it('applies to an attempt not started only while its own closing is ahead', () => {
    const extensions = [
      { number: 1, closesAt: at('16:00:00'), schedule: { closesAt: GROUP } },
      { number: 2, closesAt: null, schedule: { closesAt: GROUP } },
    ];
    expect(pendingExtension(extensions, 1, at('15:59:59'))).toBe(extensions[0]);
    expect(pendingExtension(extensions, 1, at('16:00:00'))).toBeUndefined();
    expect(pendingExtension(extensions, 2, at('14:59:59'))).toBe(extensions[1]);
    expect(pendingExtension(extensions, 2, GROUP)).toBeUndefined();
    expect(pendingExtension(extensions, 3, at('14:00:00'))).toBeUndefined();
    expect(openExtension(GROUP)).toEqual({
      OR: [{ closesAt: { gt: GROUP } }, { schedule: { closesAt: { gt: GROUP } } }],
    });
  });

  it('is closed for everyone only after every group and every own closing, grace included @BR-ACA-004.14', () => {
    const groups = [{ closesAt: GROUP }];
    expect(isClosedForEveryone(groups, [], at('15:00:10'))).toBe(false);
    expect(isClosedForEveryone(groups, [], at('15:00:11'))).toBe(true);
    expect(isClosedForEveryone(groups, [{ closesAt: null }], at('15:00:11'))).toBe(true);
    const extensions = [{ closesAt: at('16:00:00') }];
    expect(isClosedForEveryone(groups, extensions, at('16:00:10'))).toBe(false);
    expect(isClosedForEveryone(groups, extensions, at('16:00:11'))).toBe(true);
  });
});
