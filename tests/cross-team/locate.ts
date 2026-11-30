import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '../..');

export function locate(envVar: string, marker: string): string | null {
  for (const root of [process.env[envVar], repoRoot]) {
    if (root && existsSync(join(root, marker))) return root;
  }
  return null;
}

export const fileUrl = (root: string, rel: string) => join(root, rel).replaceAll('\\', '/');
