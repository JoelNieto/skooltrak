import { Injectable } from '@angular/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { Capacitor } from '@capacitor/core';

const SESSION_TOKEN_KEY = 'session_token';

/**
 * Where the session token lives between launches (FR-MOB-001.3, BR-MOB-001.1).
 *
 * On a phone it goes to the OS secure storage: Keychain on iOS, Keystore-backed storage on Android.
 * Anywhere else (a desktop browser in development, Playwright) it is kept in memory only: the
 * plugin's web fallback writes to localStorage, which BR-MOB-001.1 forbids.
 * Never log the token.
 */
@Injectable({ providedIn: 'root', useFactory: () => tokenStoreFactory() })
export abstract class TokenStore {
  abstract read(): Promise<string | null>;
  abstract write(token: string): Promise<void>;
  abstract clear(): Promise<void>;
}

export class SecureTokenStore extends TokenStore {
  async read(): Promise<string | null> {
    try {
      const value = await SecureStorage.get(SESSION_TOKEN_KEY, false);
      return typeof value === 'string' && value ? value : null;
    } catch {
      // A corrupted or unreadable item is treated as "signed out"; the user signs in again.
      return null;
    }
  }

  async write(token: string): Promise<void> {
    await SecureStorage.set(SESSION_TOKEN_KEY, token, false);
  }

  async clear(): Promise<void> {
    try {
      await SecureStorage.remove(SESSION_TOKEN_KEY);
    } catch {
      // Nothing stored: already signed out.
    }
  }
}

export class MemoryTokenStore extends TokenStore {
  #token: string | null = null;

  async read(): Promise<string | null> {
    return this.#token;
  }

  async write(token: string): Promise<void> {
    this.#token = token;
  }

  async clear(): Promise<void> {
    this.#token = null;
  }
}

/** Secure storage on a native platform, memory elsewhere. */
export function tokenStoreFactory(): TokenStore {
  return Capacitor.isNativePlatform() ? new SecureTokenStore() : new MemoryTokenStore();
}
