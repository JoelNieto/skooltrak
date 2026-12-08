import { TestBed } from '@angular/core/testing';
import { Avatar, avatarColor, CHILD_COLORS, childColor, childInitials } from './avatar';

function setup(inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(Avatar);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/** jsdom drops var() from inline colours, so read what the component computes. */
function colors(inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(Avatar);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const avatar = fixture.componentInstance as unknown as { background: () => string; foreground: () => string };
  return [avatar.background(), avatar.foreground()];
}

describe('Avatar', () => {
  it('takes the first letter of the first name and of the last word', () => {
    expect(childInitials('Ana E2E')).toBe('AE');
    expect(childInitials('maría de los Ángeles Pérez')).toBe('MP');
    expect(childInitials('Beto')).toBe('B');
    expect(childInitials('  ')).toBe('');
  });

  it('picks the colour by order, in the fixed sequence, and wraps', () => {
    expect(CHILD_COLORS).toHaveLength(8);
    expect(childColor(0)).toBe('indigo');
    expect(childColor(7)).toBe('slate');
    expect(childColor(8)).toBe('indigo');
    expect(childColor(-1)).toBe('slate');
  });

  it('shows initials on the course colour, hidden from screen readers', () => {
    const el = setup({ name: 'Sofía Herrera', color: 'teal' });
    expect(el.textContent?.trim()).toBe('SH');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(colors({ name: 'Sofía Herrera', color: 'teal' })).toEqual([
      'var(--color-course-teal)',
      'var(--color-course-teal-content)',
    ]);
  });

  it('is neutral without a colour', () => {
    expect(colors({ name: 'Ana' })).toEqual(['var(--ui-surface-2)', 'var(--ui-ink-muted)']);
  });

  it('sizes in px and is a circle or a rounded square', () => {
    const el = setup({ name: 'Ana', size: 48, shape: 'square' });
    expect(el.style.getPropertyValue('--ui-avatar-px')).toBe('48px');
    expect(el.classList).toContain('ui-avatar--square');
  });

  it('draws a photo, empty alt, in place of initials', () => {
    const el = setup({ name: 'Ana', src: '/foto.jpg' });
    const img = el.querySelector('img');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('src')).toBe('/foto.jpg');
    expect(el.textContent?.trim()).toBe('');
  });

  it('falls back to the initials when the photo fails', () => {
    const fixture = TestBed.createComponent(Avatar);
    fixture.componentRef.setInput('name', 'Ana Ruiz');
    fixture.componentRef.setInput('src', '/roto.jpg');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent?.trim()).toBe('AR');
  });

  it('draws an icon in place of initials', () => {
    const el = setup({ name: 'Colegio', icon: 'school' });
    expect(el.querySelector('ui-icon svg')).not.toBeNull();
    expect(el.textContent?.trim()).toBe('');
  });

  it('tries a photo again when its src changes after a failure (a reused row)', () => {
    const fixture = TestBed.createComponent(Avatar);
    fixture.componentRef.setInput('name', 'Ana Ruiz');
    fixture.componentRef.setInput('src', '/roto.jpg');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('img')).toBeNull();
    fixture.componentRef.setInput('src', '/nueva.jpg');
    fixture.detectChanges();
    expect(el.querySelector('img')?.getAttribute('src')).toBe('/nueva.jpg');
  });

  it('accepts the 64 px size of Detalles', () => {
    expect(setup({ name: 'Marta Herrera', size: 64 }).style.getPropertyValue('--ui-avatar-px')).toBe('64px');
  });

  it('accepts the 20 px corner size', () => {
    expect(setup({ name: 'Sofía Herrera', size: 20 }).style.getPropertyValue('--ui-avatar-px')).toBe('20px');
  });
});

describe('avatarColor', () => {
  it('maps the hue of an hsl colour to a token, the same hue to the same token', () => {
    expect(avatarColor('hsl(0, 70%, 70%)', 'a')).toBe('indigo');
    expect(avatarColor('hsl(210, 70%, 70%)', 'a')).toBe(avatarColor('hsl(210, 20%, 40%)', 'zzz'));
    expect(avatarColor('hsl(210, 70%, 70%)', 'a')).toBe('amber');
    expect(avatarColor('hsl(359, 70%, 70%)', 'a')).toBe('slate');
    expect(avatarColor('hsl(-10, 70%, 70%)', 'a')).toBe('slate');
    expect(avatarColor('hsl(400, 70%, 70%)', 'a')).toBe(avatarColor('hsl(40, 70%, 70%)', 'a'));
    // A school's primaryColor is a hex: pure blue is hue 240, the sixth token.
    expect(avatarColor('#0000ff', 'a')).toBe('green');
    expect(avatarColor('#00f', 'a')).toBe('green');
  });

  it('falls back to a stable hash of the seed without a usable colour', () => {
    for (const color of [null, undefined, '', 'not-a-color', '#808080']) {
      expect(avatarColor(color, 'student-1')).toBe(avatarColor(null, 'student-1'));
    }
    expect(CHILD_COLORS).toContain(avatarColor(null, 'student-1'));
    const seeds = Array.from({ length: 40 }, (_, i) => avatarColor(null, `id-${i}`));
    expect(new Set(seeds).size).toBeGreaterThan(3);
  });
});
