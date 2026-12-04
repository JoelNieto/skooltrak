import { isFullScreen } from './family-shell';

describe('a conversation fills the screen (FR-MOB-003.18)', () => {
  it('@FR-MOB-003.18 hides the tabs on a conversation or a channel opened from Mensajes', () => {
    expect(isFullScreen('/messages/direct/d1')).toBe(true);
    expect(isFullScreen('/messages/channels/c1?org=o')).toBe(true);
  });

  it('keeps the tabs everywhere else, including Nuevo mensaje and a course’s Canal', () => {
    expect(isFullScreen('/messages')).toBe(false);
    expect(isFullScreen('/messages/new?forChild=ana')).toBe(false);
    expect(isFullScreen('/courses/ana/math?tab=channel&channel=c1')).toBe(false);
    expect(isFullScreen('/home')).toBe(false);
  });
});
