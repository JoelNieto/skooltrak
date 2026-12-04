import { inject, Injectable, InjectionToken } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Haptics as HapticsNative, ImpactStyle, NotificationType } from '@capacitor/haptics';

/** The plugin methods this app uses. */
export type HapticsPlugin = Pick<typeof HapticsNative, 'impact' | 'notification' | 'selectionChanged'>;

/**
 * BR-MOB-001.13: the plugin, on iOS only and only in an install that has it. iOS's feedback
 * generators stay silent when System Haptics is off; the Android plugin vibrates whatever the phone's
 * touch-feedback setting says, so Android gets none. An install built before the plugin (updated by
 * a live update) and the browser get none either.
 */
export function hapticsPluginFor(platform: string, available: boolean, plugin: HapticsPlugin = HapticsNative): HapticsPlugin | null {
  return platform === 'ios' && available ? plugin : null;
}

export const HAPTICS_PLUGIN = new InjectionToken<HapticsPlugin | null>('HAPTICS_PLUGIN', {
  providedIn: 'root',
  factory: () => hapticsPluginFor(Capacitor.getPlatform(), Capacitor.isPluginAvailable('Haptics')),
});

/**
 * MOB-001-S12, FR-MOB-001.21: a light tap when something Paula did took effect. The only caller of
 * the plugin; without one it does nothing, and a plugin error never reaches the screen.
 */
@Injectable({ providedIn: 'root' })
export class Haptics {
  readonly #plugin = inject(HAPTICS_PLUGIN);

  /** A refresh started. */
  light(): void {
    this.#run((p) => p.impact({ style: ImpactStyle.Light }));
  }

  /** Sent, confirmed. */
  success(): void {
    this.#run((p) => p.notification({ type: NotificationType.Success }));
  }

  /** Couldn't send. */
  error(): void {
    this.#run((p) => p.notification({ type: NotificationType.Error }));
  }

  /** Another child, day or period chosen. */
  selection(): void {
    this.#run((p) => p.selectionChanged());
  }

  #run(call: (plugin: HapticsPlugin) => Promise<void>): void {
    if (!this.#plugin) return;
    try {
      call(this.#plugin).catch(() => undefined);
    } catch {
      // A plugin that throws synchronously changes nothing either.
    }
  }
}
