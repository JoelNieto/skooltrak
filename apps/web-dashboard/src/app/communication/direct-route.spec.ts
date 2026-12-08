import { UrlSegment, UrlSegmentGroup } from '@angular/router';
import { directMatcher } from './direct-route';

const match = (path: string) => {
  const segments = path.split('/').filter(Boolean).map((p) => new UrlSegment(p, {}));
  return directMatcher(segments, new UrlSegmentGroup(segments, {}), {} as never);
};

describe('directMatcher', () => {
  it('matches the list and a conversation, with the id as a param', () => {
    expect(match('communication/direct')?.consumed).toHaveLength(2);
    expect(match('communication/direct')?.posParams).toBeUndefined();
    expect(match('communication/direct/D1')?.posParams?.['id'].path).toBe('D1');
  });

  it('leaves the other communication routes alone', () => {
    expect(match('communication/direct-reports')).toBeNull();
    expect(match('communication/direct-reports/D1')).toBeNull();
    expect(match('communication/direct/D1/extra')).toBeNull();
    expect(match('communication/channels')).toBeNull();
  });
});
