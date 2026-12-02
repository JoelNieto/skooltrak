import { Logger } from '@nestjs/common';
import { appendFileSync } from 'fs';
import { PushMessage, PushResult, PushSender } from './push.types';

/**
 * No push provider configured (local development, or an environment without Firebase yet):
 * logs that a push would have gone out, with ids only (MOB-002 §8, privacy).
 */
export class LogPushSender implements PushSender {
  readonly name = 'log';
  readonly #logger = new Logger('PushSender');

  async send(tokens: string[], message: PushMessage): Promise<PushResult[]> {
    this.#logger.log(`push not sent (no FCM key): ${tokens.length} device(s), data ${JSON.stringify(message.data)}`);
    return tokens.map((token) => ({ token, outcome: 'sent' }));
  }
}

/**
 * e2e only (`PUSH_SENDER=file`): appends each push as a JSON line to `PUSH_FILE_PATH`, so Playwright
 * can check what would reach a phone. A token starting with `invalid-` behaves as an uninstalled
 * app (BR-MOB-002.9).
 */
export class FilePushSender implements PushSender {
  readonly name = 'file';

  constructor(private readonly path: string) {}

  async send(tokens: string[], message: PushMessage): Promise<PushResult[]> {
    return tokens.map((token) => {
      if (token.startsWith('invalid-')) return { token, outcome: 'invalid' };
      appendFileSync(this.path, `${JSON.stringify({ token, ...message, at: new Date().toISOString() })}\n`);
      return { token, outcome: 'sent' };
    });
  }
}
