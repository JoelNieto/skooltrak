import { Logger } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { PushMessage, PushResult, PushSender } from './push.types';

/** The fields of a Firebase service-account key this sender uses. */
export interface FcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

/**
 * Firebase Cloud Messaging HTTP v1, for Android and iOS (MOB-002 §6). Each environment has its own
 * Firebase project and key, held only by that environment's backend (BR-MOB-002.7).
 *
 * Urgency (FR .4): EMERGENCY and IMPORTANT go out with high priority; EMERGENCY is also
 * time-sensitive on iOS. ROUTINE is normal priority (the digest, MOB-002-S03).
 */
export class FcmPushSender implements PushSender {
  readonly name = 'fcm';
  readonly #logger = new Logger('FcmPushSender');
  #accessToken: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly account: FcmServiceAccount,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(tokens: string[], message: PushMessage): Promise<PushResult[]> {
    if (!tokens.length) return [];
    const accessToken = await this.#token();
    const url = `https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`;
    return Promise.all(
      tokens.map(async (token): Promise<PushResult> => {
        try {
          const response = await this.fetchFn(url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: fcmMessage(token, message) }),
          });
          if (response.ok) return { token, outcome: 'sent' };
          const error = (await response.json().catch(() => null)) as FcmError | null;
          return { token, outcome: isInvalidToken(response.status, error) ? 'invalid' : 'failed' };
        } catch {
          return { token, outcome: 'failed' };
        }
      }),
    );
  }

  async #token(): Promise<string> {
    if (this.#accessToken && this.#accessToken.expiresAt > Date.now() + 60_000) {
      return this.#accessToken.value;
    }
    const tokenUri = this.account.token_uri ?? DEFAULT_TOKEN_URI;
    const now = Math.floor(Date.now() / 1000);
    const assertion = jwt.sign(
      { iss: this.account.client_email, scope: SCOPE, aud: tokenUri, iat: now, exp: now + 3600 },
      this.account.private_key,
      { algorithm: 'RS256' },
    );
    const response = await this.fetchFn(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
    if (!response.ok) {
      this.#logger.error(`FCM access token request failed with ${response.status}`);
      throw new Error('FCM authentication failed');
    }
    const body = (await response.json()) as { access_token: string; expires_in: number };
    this.#accessToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return body.access_token;
  }
}

interface FcmError {
  error?: { status?: string; details?: { errorCode?: string }[] };
}

/** UNREGISTERED (404) or a malformed token (400 INVALID_ARGUMENT) means the token is dead. */
export function isInvalidToken(status: number, error: FcmError | null): boolean {
  const codes = [error?.error?.status, ...(error?.error?.details ?? []).map((d) => d.errorCode)];
  if (codes.includes('UNREGISTERED')) return true;
  return status === 400 && codes.includes('INVALID_ARGUMENT');
}

export function fcmMessage(token: string, message: PushMessage) {
  const high = message.urgency !== 'ROUTINE';
  return {
    token,
    notification: { title: message.title, body: message.body },
    data: { ...message.data, urgency: message.urgency },
    android: { priority: high ? 'HIGH' : 'NORMAL', notification: { sound: 'default' } },
    apns: {
      headers: { 'apns-priority': high ? '10' : '5' },
      payload: {
        aps: {
          sound: 'default',
          'interruption-level': message.urgency === 'EMERGENCY' ? 'time-sensitive' : high ? 'active' : 'passive',
        },
      },
    },
  };
}

/** `FCM_SERVICE_ACCOUNT_JSON`: the key as JSON, or base64-encoded JSON. Null when unset. */
export function fcmAccountFromEnv(value: string | undefined): FcmServiceAccount | null {
  if (!value?.trim()) return null;
  const raw = value.trim().startsWith('{') ? value : Buffer.from(value, 'base64').toString('utf8');
  const parsed = JSON.parse(raw) as FcmServiceAccount;
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error('FCM_SERVICE_ACCOUNT_JSON is missing project_id, client_email or private_key');
  }
  return parsed;
}
