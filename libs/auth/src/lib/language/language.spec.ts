import { resolveLanguage } from './language';

describe('resolveLanguage (BR-LOC-001.2)', () => {
  it("takes the user's own choice over the organization default", () => {
    expect(resolveLanguage('en', 'es')).toBe('en');
    expect(resolveLanguage('es', 'en')).toBe('es');
  });

  it('falls back to the organization default without a choice', () => {
    expect(resolveLanguage(null, 'en')).toBe('en');
  });

  it('falls back to Spanish with no choice and no organization', () => {
    expect(resolveLanguage(null, null)).toBe('es');
    expect(resolveLanguage(undefined, undefined)).toBe('es');
  });

  it('ignores unknown stored values', () => {
    expect(resolveLanguage('fr', 'en')).toBe('en');
    expect(resolveLanguage('fr', 'de')).toBe('es');
    expect(resolveLanguage('', 'en')).toBe('en');
  });
});
