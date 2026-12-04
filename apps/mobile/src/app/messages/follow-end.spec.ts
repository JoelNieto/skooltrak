import { nearBottom, scrollToEnd } from './direct-view';

/** MOB-001-S11: a sent message is followed only when Paula was reading the end. */
describe('following a sent message (FR-MOB-001.20)', () => {
  const doc = (scrollHeight: number) => ({ documentElement: { scrollHeight } }) as unknown as Document;
  const win = (innerHeight: number, scrollY: number, reduce = false) =>
    ({
      innerHeight,
      scrollY,
      scrollTo: vi.fn(),
      matchMedia: () => ({ matches: reduce }),
    }) as unknown as Window & { scrollTo: ReturnType<typeof vi.fn> };

  it('@FR-MOB-001.20 counts the end, or near it, as reading the end', () => {
    expect(nearBottom(win(800, 1200), doc(2000))).toBe(true);
    expect(nearBottom(win(800, 1150), doc(2000))).toBe(true);
    expect(nearBottom(win(800, 600), doc(2000))).toBe(false);
  });

  it('@FR-MOB-001.20 scrolls smoothly to the end, at once with reduce motion', () => {
    const smooth = win(800, 0);
    scrollToEnd(smooth, doc(2400));
    expect(smooth.scrollTo).toHaveBeenCalledWith({ top: 2400, behavior: 'smooth' });
    const reduced = win(800, 0, true);
    scrollToEnd(reduced, doc(2400));
    expect(reduced.scrollTo).toHaveBeenCalledWith({ top: 2400, behavior: 'auto' });
  });
});
