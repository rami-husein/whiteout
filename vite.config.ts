import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

function gitHash(): string {
  try {
    const hash = execSync('git rev-parse --short HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return hash.length > 0 ? hash : 'dev';
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  base: './',
  define: {
    __GIT_HASH__: JSON.stringify(gitHash()),
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
