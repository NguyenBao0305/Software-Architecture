import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'apps/*/test/**/*.test.ts',
      'apps/portal/src/**/*.test.ts',
      'apps/kiosk/src/**/*.test.ts',
      'tests/**/*.test.ts',
    ],
    exclude: ['**/node_modules/**', 'tests/attendance/**', 'tests/qr/**', 'tests/core/**', 'tests/security/**', 'tests/performance/**'],
    testTimeout: 15000,
  },
});
