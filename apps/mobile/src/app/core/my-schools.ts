import { MyOrganization, MySchool } from '@/shared';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Connectivity } from './connectivity';
import { OfflineCache } from './offline-cache';
import { SchoolBranding } from './school-branding';
import { Session } from './session';

/** A school as the picker lists it, with the organization it belongs to (the tenant). */
export interface SchoolChoice extends MySchool {
  organizationId: string;
  organizationName: string;
}

export type SchoolsStatus = 'idle' | 'loading' | 'ready' | 'error';

const CHOICE_KEY = 'skooltrak.activeSchool';

/**
 * MOB-001-S02: the guardian's schools and the active one (FR-MOB-001.6, .7).
 *
 * The picker lists schools (decided 2026-12-02); choosing one makes its organization the session's
 * active organization on the server (`POST /v1/organizations/active`, BR-MOB-001.3), then applies
 * the school's branding. The last choice is remembered per user on the phone. It is only a
 * preference (an id), so it lives in plain storage, never next to the session token.
 */
@Injectable({ providedIn: 'root' })
export class MySchools {
  readonly #http = inject(HttpClient);
  readonly #session = inject(Session);
  readonly #branding = inject(SchoolBranding);
  readonly #offline = inject(OfflineCache);

  readonly #status = signal<SchoolsStatus>('idle');
  readonly #schools = signal<SchoolChoice[]>([]);
  readonly #activeId = signal<string | null>(null);
  /** An organization chosen offline, still to be made active on the server. */
  #pending: string | null = null;
  #loading: Promise<void> | null = null;

  readonly status = this.#status.asReadonly();
  readonly schools = this.#schools.asReadonly();
  readonly active = computed(() => this.#schools().find((s) => s.id === this.#activeId()) ?? null);
  /** One school: no picker, and no "Cambiar colegio" (FR-MOB-001.6). */
  readonly canSwitch = computed(() => this.#schools().length > 1);

  constructor() {
    // MOB-003-S06: back online, tell the server the school chosen while offline.
    const connectivity = inject(Connectivity);
    effect(() => {
      if (connectivity.offline() || !this.#pending) return;
      const organizationId = this.#pending;
      this.#pending = null;
      this.#http.post('/api/v1/organizations/active', { organizationId }).subscribe({
        error: () => (this.#pending ??= organizationId),
      });
    });
    this.#session.signedOut.subscribe(() => this.#reset());
  }

  /** Loads the schools once per session. */
  load(): Promise<void> {
    this.#loading ??= this.#load();
    return this.#loading;
  }

  async reload(): Promise<void> {
    this.#loading = this.#load();
    await this.#loading;
  }

  /**
   * Picks the school to open without asking: the only one, or the remembered one if it is still
   * there. Returns false when the guardian has to choose.
   */
  async restore(): Promise<boolean> {
    await this.load();
    if (this.active()) return true;
    const schools = this.#schools();
    const remembered = schools.find((s) => s.id === this.#readChoice());
    const pick = schools.length === 1 ? schools[0] : remembered;
    if (!pick) return false;
    try {
      await this.choose(pick);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * MOB-004 FR .2: make an organization named by a link the active one. Keeps the active school when
   * it already belongs to it; otherwise opens that organization's first school. False when the
   * guardian has no school there (the link's item then can't be theirs).
   */
  async chooseOrganization(organizationId: string): Promise<boolean> {
    await this.load();
    if (this.active()?.organizationId === organizationId) return true;
    const school = this.#schools().find((s) => s.organizationId === organizationId);
    if (!school) return false;
    await this.choose(school);
    return true;
  }

  /**
   * FR-MOB-001.6: make this school's organization the active one, then brand the app with it.
   * Offline (MOB-003-S06), the choice applies on the phone and reaches the server once back online.
   */
  async choose(school: SchoolChoice): Promise<void> {
    try {
      await firstValueFrom(this.#http.post('/api/v1/organizations/active', { organizationId: school.organizationId }));
      this.#pending = null;
    } catch (error) {
      if (!(error instanceof HttpErrorResponse && error.status === 0)) throw error;
      this.#pending = school.organizationId;
    }
    this.#offline.setOrganization(school.organizationId);
    this.#activeId.set(school.id);
    this.#writeChoice(school.id);
    this.#branding.apply(school);
  }

  async #load(): Promise<void> {
    this.#status.set('loading');
    try {
      const organizations = await firstValueFrom(this.#http.get<MyOrganization[]>('/api/v1/me/organizations'));
      this.#schools.set(flatten(organizations));
      this.#status.set('ready');
    } catch {
      this.#status.set('error');
      this.#loading = null;
    }
  }

  #reset(): void {
    this.#schools.set([]);
    this.#activeId.set(null);
    this.#status.set('idle');
    this.#loading = null;
    this.#branding.clear();
  }

  #key(): string | null {
    const userId = this.#session.user()?.id;
    return userId ? `${CHOICE_KEY}.${userId}` : null;
  }

  #readChoice(): string | null {
    const key = this.#key();
    if (!key) return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  #writeChoice(schoolId: string): void {
    const key = this.#key();
    if (!key) return;
    try {
      localStorage.setItem(key, schoolId);
    } catch {
      // Storage unavailable: the guardian picks again next time.
    }
  }
}

/** Schools across organizations, sorted by name; each keeps its organization. */
export function flatten(organizations: MyOrganization[]): SchoolChoice[] {
  return organizations
    .flatMap((o) => o.schools.map((s) => ({ ...s, organizationId: o.id, organizationName: o.name })))
    .sort((a, b) => a.name.localeCompare(b.name));
}
