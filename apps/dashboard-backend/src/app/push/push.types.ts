/** MOB-002 FR .3: every notification has an urgency. */
export type PushUrgency = 'EMERGENCY' | 'IMPORTANT' | 'ROUTINE';

/**
 * One push. BR-MOB-002.4: never carries message text, only the school and the kind of item.
 * `data` holds ids only, for the app to open the item (FR .6, MOB-004).
 */
export interface PushMessage {
  title: string;
  body: string;
  urgency: PushUrgency;
  data: Record<string, string>;
}

export interface PushResult {
  token: string;
  /** `invalid`: the provider says the token is dead (app uninstalled); BR .9 removes it. */
  outcome: 'sent' | 'invalid' | 'failed';
}

/** Delivers pushes to device tokens. FCM in production; see push.module.ts for the others. */
export interface PushSender {
  readonly name: string;
  send(tokens: string[], message: PushMessage): Promise<PushResult[]>;
}

export const PUSH_SENDER = 'PUSH_SENDER';
