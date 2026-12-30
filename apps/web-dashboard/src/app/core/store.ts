import type { MeSchool } from '@/api-client-dashboard';
import { SchoolContext, type StoreStatus } from '#/shared';
import { computed, effect, inject, Service, signal, untracked } from '@angular/core';
import Auth from '../auth/auth';

export type { StoreStatus };

/** Fields a school may lack until the list from `GET /me/schools` loads (the onboarding pages set it first). */
type ListedOnly = 'logoUrl' | 'storeStatus' | 'timezone';

/** Only what `GET /me/schools` and the onboarding pages give: read another field only after the API sends it. */
export type CurrentSchool = Omit<MeSchool, ListedOnly> &
  Partial<Pick<MeSchool, ListedOnly>> & {
    /** Only the onboarding pages give it; `/me/schools` does not. */
    currencyCode?: string;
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
