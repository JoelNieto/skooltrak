/// <reference types='vitest' />
import { defineConfig } from 'vite';

export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
  },
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/libs/auth',
  test: {
    name: 'auth',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts}'],
    // These Nest `Test.createTestingModule` specs predate this config and need decorator metadata
    // (vitest does not emit it), so they cannot resolve constructor injection. Remove once fixed.
    exclude: [
      '**/node_modules/**',
      'src/lib/permissions/permissions.service.spec.ts',
      'src/lib/organizations/organizations.service.spec.ts',
      'src/lib/roles/roles.service.spec.ts',
      'src/lib/users/users.service.spec.ts',
    ],
    reporters: ['default'],
  },
}));
