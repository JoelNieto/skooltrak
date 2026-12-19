import { Organization } from '@/auth';
import { $Enums } from '@generated/prisma';
export class School {
    id: string;
    organization: Organization;
    slug: string | null;
    name: string;
    organizationId: string;
    shortName: string;
    logo: string;
    logoUrl?: string;
    /** Store status of the school (STO-001); only the school list fills it. */
    storeStatus?: $Enums.StoreStatus;
    address: string;
    city: string;
    state: string;
    zip: string;
    country: string;
    email: string;
    phone: string;
    website: string;
    primaryColor: string | null;
    secondaryColor: string | null;
    tertiaryColor: string | null;
    currencyCode: string;
    currentYear: number;
    schoolYearStartMonth: number;
    timezone: string;
    gradeGraceDays: number;
    createdAt: Date;
    updatedAt: Date;
}
