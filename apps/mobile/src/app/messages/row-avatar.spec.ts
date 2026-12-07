import { TestBed } from '@angular/core/testing';
import { RowAvatar } from './row-avatar';

/** PPL-001-S06 (FR .12): conversation rows draw initials; a photo only if a caller hands one in. */
describe('RowAvatar (FR-PPL-001.12)', () => {
  function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(RowAvatar);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the initials and no picture when there is no image URL (what channel and direct rows pass)', () => {
    const el = render({ avatar: { initials: 'AP' } }).nativeElement as HTMLElement;
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('.face span')?.classList.contains('hidden')).toBe(false);
    expect(el.textContent).toContain('AP');
  });

  it('draws the picture over the initials when one is given', () => {
    const el = render({ avatar: { initials: 'AP' }, imageUrl: 'https://cdn.test/a.jpg' }).nativeElement as HTMLElement;
    expect(el.querySelector('img')?.getAttribute('src')).toBe('https://cdn.test/a.jpg');
    expect(el.querySelector('.face span')?.classList.contains('hidden')).toBe(true);
  });

  it('falls back to the initials when the picture does not load', () => {
    const fixture = render({ avatar: { initials: 'AP' }, imageUrl: 'https://cdn.test/gone.jpg' });
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('.face span')?.classList.contains('hidden')).toBe(false);
  });

  it('never draws a picture on an icon avatar', () => {
    const el = render({ avatar: { icon: 'users' }, imageUrl: 'https://cdn.test/a.jpg' }).nativeElement as HTMLElement;
    expect(el.querySelector('img')).toBeNull();
  });
});
