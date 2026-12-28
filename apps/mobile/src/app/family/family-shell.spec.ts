import { isFullScreen } from './family-shell';

describe('a conversation fills the screen (FR-MOB-003.18)', () => {
  it('@FR-MOB-003.18 hides the tabs on a conversation or a channel opened from Mensajes', () => {
    expect(isFullScreen('/messages/direct/d1')).toBe(true);
    expect(isFullScreen('/messages/channels/c1?org=o')).toBe(true);
  });

  it('@FR-STO-001.23 hides the tabs on a store product, not on the store or an order', () => {
    expect(isFullScreen('/store/colegio-e2e/products/p1')).toBe(true);
    expect(isFullScreen('/store/colegio-e2e')).toBe(false);
    expect(isFullScreen('/store/colegio-e2e/orders/o1')).toBe(false);
  });

  it('@BR-COM-006.7 the retired composer address is no longer full screen: it redirects to Mensajes', () => {
    expect(isFullScreen('/messages/new?forChild=ana&toTeacher=tomas')).toBe(false);
    expect(isFullScreen('/messages/new')).toBe(false);
  });

  it('keeps the tabs everywhere else, including a course’s Canal', () => {
    expect(isFullScreen('/messages')).toBe(false);
    expect(isFullScreen('/courses/ana/math?tab=channel&channel=c1')).toBe(false);
    expect(isFullScreen('/home')).toBe(false);
  });
});
