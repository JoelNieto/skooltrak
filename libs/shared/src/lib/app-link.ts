/**
 * MOB-004-S01: the one function that builds every link the platform sends people (emails, push
 * notification payloads, copy-link buttons). Nothing assembles links by hand (BR-MOB-004.4).
 *
 * - The base is this environment's web app: `DASHBOARD_URL` when set (the admin backend sends
 *   web-dashboard links from the admin console), else `APP_URL`. A staging backend therefore never
 *   links to production (BR-MOB-001.5).
 * - A link to a school item carries the organization it belongs to as `?org=<organizationId>`
 *   (FR-MOB-004.2). The parameter is only a hint: every request is still checked by the API
 *   (BR-MOB-004.1). Authentication links (sign-in, password reset, invitations) carry no
 *   organization (BR-MOB-004.3).
 * - Links contain ids only, never names or message text (MOB-004 §8).
 */

export const ORG_PARAM = 'org';

/** Environment variables, as on the server (`process.env`). Kept free of Node types for the web builds. */
export type AppLinkEnv = Record<string, string | undefined>;

/** The server's environment; empty in a browser (links are built on the server). */
function serverEnv(): AppLinkEnv {
  return (globalThis as { process?: { env?: AppLinkEnv } }).process?.env ?? {};
}

const LOCAL_WEB = 'http://localhost:4200';

export interface AppLinkOptions {
  /** The organization the item belongs to; omit for authentication links. */
  organizationId?: string | null;
  /** Extra query parameters (tokens, emails…). Values are URL-encoded. */
  query?: Record<string, string>;
}

/** The web app's origin for this environment, without a trailing slash. */
export function appBaseUrl(env: AppLinkEnv = serverEnv()): string {
  const base = env['DASHBOARD_URL'] || env['APP_URL'] || LOCAL_WEB;
  return base.replace(/\/+$/, '');
}

/**
 * `buildAppLink('/communication/channels/abc', { organizationId: 'org-1' })`
 * → `https://app.skooltrak.com/communication/channels/abc?org=org-1`
 */
export function buildAppLink(path: string, options: AppLinkOptions = {}, env: AppLinkEnv = serverEnv()): string {
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new Error(`buildAppLink expects an app path starting with "/", got "${path}"`);
  }
  if (path.includes('?') || path.includes('#')) {
    throw new Error('buildAppLink: pass query parameters through `options.query`');
  }
  const params = new URLSearchParams(options.query ?? {});
  if (options.organizationId) {
    params.set(ORG_PARAM, options.organizationId);
  }
  const search = params.toString();
  return `${appBaseUrl(env)}${path}${search ? `?${search}` : ''}`;
}
