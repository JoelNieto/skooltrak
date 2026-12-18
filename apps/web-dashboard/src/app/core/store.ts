import { SchoolContext } from '#/shared';
import { computed, effect, inject, Service, signal, untracked } from '@angular/core';
import { Prisma } from '@generated/prisma';
import Auth from '../auth/auth';

/** STO-001: a school's store; no store at all counts as `OFF`. */
export type StoreStatus = 'OFF' | 'DRAFT' | 'OPEN' | 'PAUSED';

type BaseSchool = Prisma.SchoolGetPayload<{ include: undefined }>;

export type CurrentSchool = Omit<
  BaseSchool,
  'primaryColor' | 'secondaryColor' | 'tertiaryColor' | 'schoolYearStartMonth' | 'timezone' | 'gradeGraceDays'
> & {
  /** May be missing from some client-constructed objects until synced from API */
  slug?: string | null;
  /** STO-001: the school's store status; absent until the school list loads (read as OFF). */
  storeStatus?: StoreStatus;
  logoUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  tertiaryColor?: string | null;
  /** Month (1-12) the academic year starts; defaults to 3 (March) when absent */
  schoolYearStartMonth?: number;
  /** IANA timezone; the API defaults it to America/Panama */
  timezone?: string;
  /** ASM-002 BR .1: days after a period ends that teachers may still grade; defaults to 5 */
  gradeGraceDays?: number;
};

@Service()
export default class Store {
  private auth = inject(Auth);
  private schoolContext = inject(SchoolContext);
  public currentSchool = signal<CurrentSchool | null>(null);

  public currentSchoolId = computed(() => this.currentSchool()?.id);
  public currentOrganizationId = computed(() => this.currentSchool()?.organizationId);

  public currentTeacher = computed(() => this.auth.user()?.teacher);
  public currentStudent = computed(() => this.auth.user()?.student);
  public currentStudentId = computed(() => this.currentStudent()?.id);
  public currentStudentGroupId = computed(() => this.currentStudent()?.classGroupId);

  constructor() {
    // Nothing of the previous user survives: signing out (no user) or signing in as someone else clears the school.
    let previousUserId: string | undefined;
    effect(() => {
      const userId = this.auth.user()?.id as string | undefined;
      if (previousUserId !== userId && (!userId || previousUserId)) {
        untracked(() => this.currentSchool.set(null));
      }
      previousUserId = userId;
    });
    effect(() => {
      const school = this.currentSchool();
      this.schoolContext.currentSchoolId.set(school?.id ?? null);
      this.schoolContext.currentSchoolSlug.set(school?.slug ?? null);
      this.schoolContext.currentSchoolName.set(school?.name ?? null);
      /** Same as sidebar: `logo` is storage key; only `logoUrl` is a presigned URL from GraphQL. */
      this.schoolContext.currentSchoolLogoUrl.set(school?.logoUrl ?? null);
      if (school?.currencyCode) {
        this.schoolContext.currencyCode.set(school.currencyCode);
      }
    });
  }
}
