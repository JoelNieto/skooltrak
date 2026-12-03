/**
 * The *Versión* line of Mi cuenta (FR-MOB-001.4): the native app's version and build from the
 * store, plus the live update it runs when Capgo replaced the built-in web layer (MOB-001-S03,
 * FR-MOB-001.9), e.g. "1.0 (1) · actualización 1.0.86". Outside production the environment is
 * named too, so a test build is never mistaken for the real app.
 */
export function versionText(
  native: { version: string; build: string },
  bundle: { id: string; version: string } | null,
  environment: string,
): string {
  const parts = [`${native.version} (${native.build})`];
  // `builtin`: no update applied yet, the phone runs what the store build shipped.
  if (bundle && bundle.id !== 'builtin' && bundle.version && bundle.version !== 'builtin') {
    parts.push(`actualización ${bundle.version}`);
  }
  if (environment !== 'production') parts.push(environment);
  return parts.join(' · ');
}
