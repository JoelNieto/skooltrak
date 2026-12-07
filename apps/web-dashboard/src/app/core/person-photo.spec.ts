import { TestBed } from '@angular/core/testing';
import { PersonPhoto } from './person-photo';

function render(inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(PersonPhoto);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture;
}

describe('PersonPhoto', () => {
  const base = { name: 'Ana Pérez', initials: 'AP', color: '#c33' };

  it('shows the photo with the person name as alt', () => {
    const el = render({ ...base, url: 'https://files.test/ana.jpg' }).nativeElement as HTMLElement;
    const img = el.querySelector('img');
    expect(img?.getAttribute('alt')).toBe('Ana Pérez');
    expect(img?.getAttribute('src')).toBe('https://files.test/ana.jpg');
    expect(el.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it.each([null, undefined, ''])('shows hidden initials on the colour without a photo (%s)', (url) => {
    const el = render({ ...base, url }).nativeElement as HTMLElement;
    expect(el.querySelector('img')).toBeNull();
    const placeholder = el.querySelector('[aria-hidden="true"]');
    expect(placeholder?.textContent?.trim()).toBe('AP');
    expect(el.querySelector<HTMLElement>('.rounded-full')?.style.background).toContain('rgb(204, 51, 51)');
  });

  it('falls back to the initials when the photo fails to load', () => {
    const fixture = render({ ...base, url: 'https://files.test/broken.jpg' });
    fixture.nativeElement.querySelector('img').dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('AP');
  });
});
