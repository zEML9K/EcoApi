import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/eco/**/*.test.js', 'tests/eco.*.test.js']
  }
});