import { Injectable } from '@angular/core';
import { MobileUser } from './mobile-access';

const PREFIX = 'skooltrak.offline.';
const SESSION_KEY = `${PREFIX}session`;
/** BR-MOB-003.4, decided 2026-12-03: what was loaded in the last 30 days. */
export const OFFLINE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

interface Entry<T> {
  savedAt: string;
  body: T;
}

/**
 * MOB-003-S06 (FR-MOB-003.11, BR-MOB-003.4): the phone's copy of what the guardian last loaded,
 * for reading without a connection. One entry per request (path and query), per user and active
 * organization (the schools list, needed before one is chosen, per user only); entries
 * older than 30 days are dropped; everything goes on sign-out. Kept in the web view's storage, on
 * the phone only. The last signed-in user is kept too, tied to the stored session token by a
 * fingerprint (never the token itself), so the app opens offline.
 */
@Injectable({ providedIn: 'root' })
export class OfflineCache {
  #userId: string | null = null;
  #organizationId: string | null = null;

  /** Entries are read and written for this user only; null turns the cache off. */
  setUser(userId: string | null): void {
    this.#userId = userId;
  }

  /** The school's organization the guardian has open; entries are kept per organization. */
  setOrganization(organizationId: string | null): void {
    this.#organizationId = organizationId;
  }

  /** `perUser`: the entry doesn't depend on the open school (the schools list). */
  save(request: string, body: unknown, now = new Date(), perUser = false): void {
    if (!this.#userId) return;
    this.#write(this.#key(request, perUser), { savedAt: now.toISOString(), body });
  }

  read<T>(request: string, now = new Date(), perUser = false): Entry<T> | null {
    if (!this.#userId) return null;
    const entry = this.#read<T>(this.#key(request, perUser));
    return entry && fresh(entry, now) ? entry : null;
  }

  saveSession(token: string, user: MobileUser, now = new Date()): void {
    this.#write(SESSION_KEY, { savedAt: now.toISOString(), body: { fingerprint: fingerprint(token), user } });
  }

  /** The user last signed in with this token, if it was within 30 days. */
  readSession(token: string, now = new Date()): MobileUser | null {
    const entry = this.#read<{ fingerprint: string; user: MobileUser }>(SESSION_KEY);
    return entry && fresh(entry, now) && entry.body.fingerprint === fingerprint(token) ? entry.body.user : null;
  }

  /** Drops entries older than 30 days (on start). */
  prune(now = new Date()): void {
    for (const key of keys()) {
      const entry = this.#read<unknown>(key);
      if (!entry || !fresh(entry, now)) remove(key);
    }
  }

  /** FR-MOB-001.4, BR-MOB-003.4: forget everything on sign-out. */
  clear(): void {
    this.#userId = null;
    this.#organizationId = null;
    for (const key of keys()) remove(key);
  }

  #key(request: string, perUser: boolean): string {
    const scope = perUser ? 'all' : (this.#organizationId ?? 'none');
    return `${PREFIX}${this.#userId}.${scope}.${request}`;
  }

  #read<T>(key: string): Entry<T> | null {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as Entry<T>) : null;
    } catch {
      return null;
    }
  }

  #write(key: string, entry: Entry<unknown>): void {
    const value = JSON.stringify(entry);
    try {
      localStorage.setItem(key, value);
    } catch {
      // Full: make room by dropping the oldest entries, then try once more; else go without.
      try {
        this.#dropOldest(key);
        localStorage.setItem(key, value);
      } catch {
        // Reading offline is a convenience: never fail the screen for it.
      }
    }
  }

  #dropOldest(keep: string): void {
    const dated = keys()
      .filter((k) => k !== keep && k !== SESSION_KEY)
      .map((k) => ({ k, savedAt: this.#read<unknown>(k)?.savedAt ?? '' }))
      .sort((a, b) => a.savedAt.localeCompare(b.savedAt));
    for (const { k } of dated.slice(0, Math.max(1, Math.ceil(dated.length / 4)))) remove(k);
  }
}

function fresh(entry: Entry<unknown>, now: Date): boolean {
  return now.getTime() - new Date(entry.savedAt).getTime() <= OFFLINE_MAX_AGE_MS;
}

function keys(): string[] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
  } catch {
    return [];
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to do.
  }
}

/** A short, non-reversible fingerprint of the session token (FNV-1a), to tell sessions apart. */
export function fingerprint(token: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}
