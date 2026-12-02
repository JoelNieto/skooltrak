import type { MobileEnvironment } from './mobile-environment';

/**
 * Local development in a desktop browser (`nx serve mobile`). API calls stay relative and the dev
 * server proxies `/api` to the local dashboard API. The token is kept in memory only here
 * (BR-MOB-001.1), so a reload signs you out.
 */
export const environment: MobileEnvironment = {
  name: 'local',
  apiBaseUrl: '',
  webAppUrl: 'http://localhost:4200',
};
