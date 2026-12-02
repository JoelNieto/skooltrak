import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { appBaseUrl, buildAppLink } from '@/shared';

const PROD = { APP_URL: 'https://app.skooltrak.com' };

describe('buildAppLink (MOB-004-S01)', () => {
  it('@FR-MOB-004.2 adds the organization of a school item as ?org=', () => {
    expect(buildAppLink('/communication/channels/c1', { organizationId: 'org-1' }, PROD)).toBe(
      'https://app.skooltrak.com/communication/channels/c1?org=org-1',
    );
  });

  it('@BR-MOB-004.3 leaves the organization out of authentication links, and encodes their query', () => {
    expect(buildAppLink('/reset-password', { query: { token: 't+1', email: 'a@b.test' } }, PROD)).toBe(
      'https://app.skooltrak.com/reset-password?token=t%2B1&email=a%40b.test',
    );
  });

  it('puts the organization after other parameters', () => {
    expect(buildAppLink('/parent/finances', { query: { tab: 'pay' }, organizationId: 'o' }, PROD)).toBe(
      'https://app.skooltrak.com/parent/finances?tab=pay&org=o',
    );
  });

  it('@BR-MOB-004.4 uses this environment’s base: DASHBOARD_URL, else APP_URL, else local', () => {
    expect(appBaseUrl({ DASHBOARD_URL: 'https://staging.skooltrak.com/', APP_URL: 'https://admin.x' })).toBe(
      'https://staging.skooltrak.com',
    );
    expect(appBaseUrl(PROD)).toBe('https://app.skooltrak.com');
    expect(appBaseUrl({})).toBe('http://localhost:4200');
  });

  it('only accepts app paths, with query parameters passed separately', () => {
    expect(() => buildAppLink('https://evil.test/x', {}, PROD)).toThrow();
    expect(() => buildAppLink('//evil.test/x', {}, PROD)).toThrow();
    expect(() => buildAppLink('/x?org=1', {}, PROD)).toThrow();
  });
});

/**
 * BR-MOB-004.4: nothing assembles links by hand. Server code may read APP_URL / DASHBOARD_URL only
 * through `appBaseUrl()` in libs/shared/src/lib/app-link.ts (and better-auth's trusted origins, which
 * is not a link).
 */
describe('one link builder (BR-MOB-004.4)', () => {
  const root = join(__dirname, '../../../../..');
  const dirs = ['apps/dashboard-backend/src', 'apps/admin-backend/src', 'libs/auth/src'];
  const allowed = new Set<string>();
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
    });

  it('no server file builds links from APP_URL or DASHBOARD_URL', () => {
    const offenders = dirs
      .flatMap((d) => files(join(root, d)))
      .map((f) => relative(root, f))
      .filter((f) => !allowed.has(f))
      .flatMap((f) =>
        readFileSync(join(root, f), 'utf8')
          .split('\n')
          .map((line, i) => ({ f, line, i: i + 1 }))
          .filter(({ line }) => /process\.env\[['"](APP_URL|DASHBOARD_URL)['"]\]/.test(line))
          .filter(({ f, line }) => !(f === 'libs/auth/src/lib/better-auth.ts' && /\|\| 'http:\/\/localhost:3000',$/.test(line.trim()))),
      )
      .map(({ f, i, line }) => `${f}:${i}: ${line.trim()}`);
    expect(offenders).toEqual([]);
  });
});
