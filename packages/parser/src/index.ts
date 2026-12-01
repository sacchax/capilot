import { resolve } from 'node:path';
import fg from 'fast-glob';
import { CapilotError } from '@capilot/core';

export interface DiscoverOptions {
  root: string;
  include?: string[];
  exclude?: string[];
}

const DEFAULT_INCLUDE = ['**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}'];
const DEFAULT_EXCLUDE = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/coverage/**',
];

export async function discoverSourceFiles(options: DiscoverOptions): Promise<string[]> {
  const root = resolve(options.root);
  try {
    const files = await fg(options.include ?? DEFAULT_INCLUDE, {
      cwd: root,
      absolute: true,
      onlyFiles: true,
      followSymbolicLinks: false,
      ignore: [...DEFAULT_EXCLUDE, ...(options.exclude ?? [])],
    });
    return files.sort();
  } catch (cause) {
    throw new CapilotError('Unable to discover source files.', 'SOURCE_DISCOVERY_FAILED', {
      cause,
    });
  }
}
