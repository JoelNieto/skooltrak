import type { MobileEnvironment } from './mobile-environment';

/** Playwright (`web-dashboard-e2e`, project `mobile`): API proxied to the isolated e2e API on :3100. */
export const environment: MobileEnvironment = {
  name: 'local',
  apiBaseUrl: '',
  webAppUrl: 'http://localhost:4300',
};
