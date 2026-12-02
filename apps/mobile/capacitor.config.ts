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
  },
};

export default config;
