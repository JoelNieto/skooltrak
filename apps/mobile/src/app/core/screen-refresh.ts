import { DestroyRef, inject, Injectable, Signal } from '@angular/core';

/** Something a screen can reload: an `rxResource` or `httpResource`. */
export interface Reloadable {
  reload(): boolean;
  isLoading: Signal<boolean>;
}

type Task = () => Promise<unknown>;

/** How long a refresh waits for its reloads before the spinner gives up. */
const SETTLE_TIMEOUT_MS = 15_000;
const SETTLE_POLL_MS = 50;

/**
 * MOB-001-S06 (FR-MOB-001.12, .13): what "refresh" reloads. Each open screen registers its data with
 * `refreshable(...)`, and the app frame registers its counters; coming back from the background and
 * pulling down both call `refresh()`. A reload keeps the current value on screen (resources stay
 * `reloading`, not empty), so nothing flashes back to a loading placeholder.
 */
@Injectable({ providedIn: 'root' })
export class ScreenRefresh {
  readonly #tasks = new Set<Task>();

  /** Adds a reload task; it is removed when `destroyRef` is destroyed (the screen closes). */
  register(task: Task, destroyRef?: DestroyRef): void {
    this.#tasks.add(task);
    destroyRef?.onDestroy(() => this.#tasks.delete(task));
  }

  /** Reloads everything registered, resolving once all of it settled (or after 15 s). */
  async refresh(): Promise<void> {
    await Promise.allSettled([...this.#tasks].map((task) => task()));
  }
}

/**
 * Registers a screen's resources with `ScreenRefresh` for as long as the screen is open. Call it in
 * a field initializer or constructor: `constructor() { refreshable(this.home, this.children); }`.
 */
export function refreshable(...resources: Reloadable[]): void {
  inject(ScreenRefresh).register(() => reloadAll(resources), inject(DestroyRef));
}

/** Reloads the resources and waits until none is loading. */
export async function reloadAll(resources: Reloadable[]): Promise<void> {
  for (const r of resources) r.reload();
  const started = Date.now();
  while (resources.some((r) => r.isLoading()) && Date.now() - started < SETTLE_TIMEOUT_MS) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_POLL_MS));
  }
}
