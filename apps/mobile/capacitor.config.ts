import type { CapacitorConfig } from '@capacitor/cli';

/**
 * One app for every school (FR-MOB-001.1). The web layer is the `mobile` Angular build; run
 * `bun nx run mobile:cap-sync:<production|staging|dev>` to build it for an environment and copy it
 * into the native projects (BR-MOB-001.5).
 *
 * The web view's origin is capacitor://localhost on iOS and https://localhost on Android; both must
 * be in the API's CORS_ORIGINS and TRUSTED_ORIGINS (see .env.example).
 */
/// <reference types="@capacitor-firebase/messaging" />

const config: CapacitorConfig = {
  appId: 'io.quadratics.skooltrak',
  appName: 'Skooltrak',
  webDir: '../../dist/apps/mobile/browser',
  android: {
    // Android 8 (API 26) is the minimum (FRD §10); set in android/variables.gradle.
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'never',
  },
  plugins: {
    Keyboard: {
      resizeOnFullScreen: true,
    },
    // MOB-001-S03: Capgo live updates of the web layer (FR-MOB-001.9, .10). Set up by Capgo's
    // onboarding; `notifyAppReady()` in src/main.ts confirms each update, or Capgo rolls it back.
    // MOB-002: push through Firebase Cloud Messaging on Android and iOS. Each environment ships its
    // own google-services.json / GoogleService-Info.plist (BR-MOB-002.7); without them the app runs
    // and simply doesn't register for push.
    FirebaseMessaging: {
      presentationOptions: ['alert', 'badge', 'sound'],
    },
    CapacitorUpdater: {
      version: '0.0.0',
      appId: 'io.quadratics.skooltrak',
      autoUpdate: 'atBackground',
    },
  },
  // @capacitor-firebase/messaging with SwiftPM: avoids a package identity collision (plugin README).
  experimental: {
    ios: { spm: { packageOptions: { '@capacitor-firebase/messaging': { symlink: true } } } },
  },
};

export default config;
