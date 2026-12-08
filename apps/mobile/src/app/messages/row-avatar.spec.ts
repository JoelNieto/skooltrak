import { TestBed } from '@angular/core/testing';
import { RowAvatar } from './row-avatar';

/** COM-006-S02: a person's photo over initials on their colour, a student corner, the inbox crest. */
describe('RowAvatar (FR-PPL-001.12, COM-006 FR .1-.4)', () => {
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

  it('@FR-COM-006.4 gives a new photo another try after one failed (a refreshed URL)', () => {
    const fixture = render({ avatar: { initials: 'AP' }, imageUrl: 'https://cdn.test/expired.jpg' });
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('img')).toBeNull();
    fixture.componentRef.setInput('imageUrl', 'https://cdn.test/fresh.jpg');
    fixture.detectChanges();
    expect(el.querySelector('img')?.getAttribute('src')).toBe('https://cdn.test/fresh.jpg');
  });

  it('@FR-COM-006.1 puts the initials of a person on their colour token, never a raw colour', () => {
    const face = render({ avatar: { initials: 'AP', id: 'u1', color: 'hsl(210, 70%, 70%)' } }).nativeElement.querySelector('.face') as HTMLElement;
    expect(face.style.getPropertyValue('--face-bg')).toMatch(/^var\(--color-course-[a-z]+\)$/);
    expect(face.style.getPropertyValue('--face-ink')).toMatch(/^var\(--color-course-[a-z]+-content\)$/);
    expect(face.getAttribute('style')).not.toContain('hsl');
  });

  it('keeps the neutral fill for initials without a colour and for channel icons', () => {
    for (const avatar of [{ initials: 'AP' }, { icon: 'users' }]) {
      const face = render({ avatar }).nativeElement.querySelector('.face') as HTMLElement;
      expect(face.style.getPropertyValue('--face-bg')).toBe('');
    }
  });

  it('@FR-COM-006.2 draws the student on the corner, in place of the school crest', () => {
    const school = { id: 's', name: 'Colegio Norte', logoUrl: null, primaryColor: null };
    const student = { id: 'st', name: 'Sofía Herrera', imageUrl: 'https://cdn.test/sofia.jpg', color: null };
    const el = render({ avatar: { initials: 'AP' }, school, student }).nativeElement as HTMLElement;
    const corner = el.querySelector('ui-avatar.corner') as HTMLElement;
    expect(corner.querySelector('img')?.getAttribute('src')).toBe('https://cdn.test/sofia.jpg');
    expect(el.querySelector('mob-school-crest')).toBeNull();
  });

  it('@FR-COM-006.2 the student corner shows initials when the photo is missing or fails', () => {
    const student = { id: 'st', name: 'Sofía Herrera', imageUrl: 'https://cdn.test/gone.jpg', color: null };
    const fixture = render({ avatar: { initials: 'AP' }, student });
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('ui-avatar.corner img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('ui-avatar.corner img')).toBeNull();
    expect(el.querySelector('ui-avatar.corner')?.textContent?.trim()).toBe('SH');
  });

  it('still draws the school crest on the corner when there is no student (channels, rows without a child)', () => {
    const school = { id: 's', name: 'Colegio Norte', logoUrl: null, primaryColor: null };
    const el = render({ avatar: { icon: 'users' }, school }).nativeElement as HTMLElement;
    expect(el.querySelector('mob-school-crest.crest')).not.toBeNull();
    expect(el.querySelector('ui-avatar.corner')).toBeNull();
  });

  it('@FR-COM-006.3 draws the school crest as the avatar (logo, else its initials) and no second crest on the corner', () => {
    const crest = { id: 's', name: 'Colegio Norte', logoUrl: 'https://cdn.test/logo.png', primaryColor: '#123456' };
    const school = { ...crest };
    const el = render({ avatar: { crest }, school }).nativeElement as HTMLElement;
    expect(el.querySelector('.face')).toBeNull();
    expect(el.querySelectorAll('mob-school-crest')).toHaveLength(1);
    expect(el.querySelector('mob-school-crest img')?.getAttribute('src')).toBe('https://cdn.test/logo.png');
    const bare = render({ avatar: { crest: { ...crest, logoUrl: null } } }).nativeElement as HTMLElement;
    expect(bare.querySelector('mob-school-crest')?.textContent?.trim()).toBe('CN');
  });

  it('has a block box, so its size holds outside a flex row (the thread’s avatar slot)', () => {
    const el = render({ avatar: { initials: 'AP' } }).nativeElement as HTMLElement;
    expect(getComputedStyle(el).display).toBe('block');
  });
});
