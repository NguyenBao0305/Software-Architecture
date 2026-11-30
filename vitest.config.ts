import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@tmc/core': path.resolve(__dirname, 'packages/core/src/index.ts'),
      '@tmc/iam-audit': path.resolve(__dirname, 'packages/iam-audit/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});