import { defineConfig } from '@capilot/core';

export default defineConfig({
  project: {
    name: 'Example API',
    version: '1.0.0',
  },
  source: {
    directory: './src',
    include: ['**/*.ts'],
    exclude: ['**/*.test.ts', '**/*.spec.ts'],
  },
  framework: 'express',
  output: {
    directory: './docs/api',
    formats: ['openapi', 'markdown'],
  },
});
