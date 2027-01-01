/**
 * The time left of an attempt (FR-ACA-004.11, BR .8). The server's clock decides: the page only shows the
 * count, from the server's `now` and the device's clock, so that it survives a sleeping device.
 */

const MINUTE = 60_000;

/** The minutes that are announced. */
export type Warning = 5 | 1;

export class QuizClock {
  /** Server time minus device time, as of the last answer. */
  #offset = 0;
  readonly #announced = new Set<Warning>();

  sync(serverNow: string, deviceNow = Date.now()): void {
    this.#offset = Date.parse(serverNow) - deviceNow;
  }

  /** The server's time now, in milliseconds. */
  now(deviceNow = Date.now()): number {
    return deviceNow + this.#offset;
  }

  /** Milliseconds until `instant`; negative once past. */
  until(instant: string, deviceNow = Date.now()): number {
    return Date.parse(instant) - this.now(deviceNow);
  }

  /** The warning to say now, each one once; after a long sleep only the closer one. */
  warning(remaining: number): Warning | null {
    if (remaining <= 0) return null;
    const due = warningFor(remaining);
    if (due === null || this.#announced.has(due)) return null;
    this.#announced.add(due);
    if (due === 1) this.#announced.add(5);
    return due;
  }

  /** More time was given: a warning that no longer applies is said again when it does. True if one was. */
  rearm(remaining: number): boolean {
    let forgot = false;
    for (const minutes of this.#announced) {
      if (remaining > minutes * MINUTE) forgot = this.#announced.delete(minutes) || forgot;
    }
    return forgot;
  }
}

/** Which of the two warnings applies to what is left. */
export function warningFor(remaining: number): Warning | null {
  if (remaining <= MINUTE) return 1;
  return remaining <= 5 * MINUTE ? 5 : null;
}

/** "4:05", or "1:00:00" from an hour on. Digits only, the same in every language. */
export function countdown(remaining: number): string {
  const total = Math.ceil(Math.max(0, remaining) / 1000);
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(total % 60)}`;
}
