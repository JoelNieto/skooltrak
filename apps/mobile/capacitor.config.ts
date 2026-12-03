import type { CapacitorConfig } from '@capacitor/cli';

/**
 * One app for every school (FR-MOB-001.1). The web layer is the `mobile` Angular build; run
 * `bun nx run mobile:cap-sync:<production|staging|dev>` to build it for an environment and copy it
 * into the native projects (BR-MOB-001.5).
 *
 * The web view's origin is capacitor://localhost on iOS and https://localhost on Android; both must
 * be in the API's CORS_ORIGINS and TRUSTED_ORIGINS (see .env.example).
 */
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
    CapacitorUpdater: {
      // The version of the web layer built into the store app. Keep it equal to the store version
      // (`apps/mobile/package.json` "version", Xcode MARKETING_VERSION, Android versionName): CI
      // uploads bundles as <MAJOR.MINOR>.<run number>, and the `production` channel only delivers
      // bundles of the app's own major version. 0.0.0 here kept every 1.0.x update off the phones.
      // Native setting: a change needs `nx run mobile:cap-sync:production` and a new native build.
      version: '1.0.0',
      appId: 'io.quadratics.skooltrak',
      autoUpdate: 'atBackground',
    },
  },
};

export default config;
