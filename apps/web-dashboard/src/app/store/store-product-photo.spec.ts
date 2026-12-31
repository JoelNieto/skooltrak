import { provideI18n } from '../core/i18n/i18n';
import { provideI18n } from '../core/i18n/i18n';
import { TestBed } from '@angular/core/testing';
import { StoreProductPhoto } from './store-product-photo';

/** STO-001-S15 FR .13: the photo, the placeholder, and the fallback when the link fails. */
describe('StoreProductPhoto (STO-001-S15)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideI18n()] }));

  function render(src: string | null) {
    const fixture = TestBed.createComponent(StoreProductPhoto);
    fixture.componentRef.setInput('src', src);
    fixture.componentRef.setInput('alt', 'Polo E2E');
    fixture.detectChanges();
    return fixture;
  }
  const q = (f: ReturnType<typeof render>, id: string) =>
    (f.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);

  it('shows the photo when there is a link', () => {
    const f = render('https://r2.test/a.jpg');
    expect(q(f, 'product-photo')?.getAttribute('src')).toBe('https://r2.test/a.jpg');
    expect(q(f, 'photo-placeholder')).toBeNull();
  });

  it('shows the placeholder tile with no link', () => {
    const f = render(null);
    expect(q(f, 'product-photo')).toBeNull();
    expect(q(f, 'photo-placeholder')).not.toBeNull();
  });

  it('falls back to the placeholder when the image fails, and tries a new link', () => {
    const f = render('https://r2.test/expired.jpg');
    q(f, 'product-photo')!.dispatchEvent(new Event('error'));
    f.detectChanges();
    expect(q(f, 'product-photo')).toBeNull();
    expect(q(f, 'photo-placeholder')).not.toBeNull();

    f.componentRef.setInput('src', 'https://r2.test/fresh.jpg');
    f.detectChanges();
    expect(q(f, 'product-photo')?.getAttribute('src')).toBe('https://r2.test/fresh.jpg');
  });
});
