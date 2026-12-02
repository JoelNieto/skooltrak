import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { environment } from '../../environments/environment';

/** A page of the web app, e.g. `webAppLink('/forgot-password')`. */
export function webAppLink(path: string): string {
  return `${environment.webAppUrl}${path}`;
}

/**
 * Opens a URL in the phone's browser (FR-MOB-001.5, FR-MOB-001.8), outside the app's web view.
 * In a desktop browser it opens a new tab.
 */
export async function openExternal(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
    return;
  }
  window.open(url, '_blank', 'noopener');
}
