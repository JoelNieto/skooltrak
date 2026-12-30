import type { MeSchool } from '@/api-client-dashboard';

/** One school exactly as `GET /me/schools` sends it; typed with the API's model so it can't drift from it. */
export const meSchool: MeSchool = {
  id: 's1',
  organizationId: 'o1',
  name: 'Colegio Norte',
  shortName: 'CN',
  slug: 'norte',
  logo: null,
  logoUrl: null,
  city: 'Panamá',
  currentYear: 2026,
  timezone: 'America/Panama',
  primaryColor: '#123456',
  secondaryColor: null,
  tertiaryColor: null,
  storeStatus: 'OFF',
};
