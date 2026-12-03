import { versionText } from './app-version';

describe('versionText (FR-MOB-001.4, .9)', () => {
  const native = { version: '1.0', build: '1' };

  it('shows the live update the phone runs', () => {
    expect(versionText(native, { id: 'a1b2', version: '1.0.86' }, 'production')).toBe('1.0 (1) · actualización 1.0.86');
  });

  it('shows only the store version while the built-in web layer runs', () => {
    expect(versionText(native, { id: 'builtin', version: 'builtin' }, 'production')).toBe('1.0 (1)');
    expect(versionText(native, null, 'production')).toBe('1.0 (1)');
  });

  it('names the environment outside production', () => {
    expect(versionText(native, { id: 'a1b2', version: '1.0.86' }, 'staging')).toBe('1.0 (1) · actualización 1.0.86 · staging');
    expect(versionText(native, null, 'dev')).toBe('1.0 (1) · dev');
  });
});
