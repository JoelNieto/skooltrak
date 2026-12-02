/**
 * Each build talks only to its own environment (BR-MOB-001.5). The Angular build configuration
 * (`production`, `staging`, `dev`) swaps `environment.ts` for the matching file.
 */
export interface MobileEnvironment {
  name: 'local' | 'dev' | 'staging' | 'production';
  /** Origin of the dashboard API, without a trailing slash. Empty = same origin (proxied). */
  apiBaseUrl: string;
  /** Origin of the web app, for "available on the web" and "forgot password" links. */
  webAppUrl: string;
}
