import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/runtime/**/*.test.ts'], environment: 'node', css: true, testTimeout: 20000, hookTimeout: 30000, fileParallelism: false },
});
