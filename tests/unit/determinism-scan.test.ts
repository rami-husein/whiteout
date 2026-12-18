import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCAN_DIRS = ['src/core/worldgen', 'src/vendor'];
const SCAN_FILES = ['src/core/noise.ts', 'src/core/math.ts', 'src/core/rng.ts'];

const BANNED: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Math.sin', pattern: /Math\.sin\b/ },
  { label: 'Math.cos', pattern: /Math\.cos\b/ },
  { label: 'Math.tan', pattern: /Math\.tan\b/ },
  { label: 'Math.asin', pattern: /Math\.asin\b/ },
  { label: 'Math.acos', pattern: /Math\.acos\b/ },
  { label: 'Math.atan', pattern: /Math\.atan/ },
  { label: 'Math.sinh', pattern: /Math\.sinh\b/ },
  { label: 'Math.cosh', pattern: /Math\.cosh\b/ },
  { label: 'Math.tanh', pattern: /Math\.tanh\b/ },
  { label: 'Math.exp', pattern: /Math\.exp/ },
  { label: 'Math.log', pattern: /Math\.log/ },
  { label: 'Math.pow', pattern: /Math\.pow\b/ },
  { label: 'Math.cbrt', pattern: /Math\.cbrt\b/ },
  { label: 'Math.hypot', pattern: /Math\.hypot\b/ },
  { label: 'Math.random', pattern: /Math\.random\b/ },
  { label: 'Date', pattern: /\bDate\b/ },
  { label: 'performance.now', pattern: /performance\.now/ },
  { label: 'Intl', pattern: /\bIntl\b/ },
  { label: '**', pattern: /\*\*/ },
];

export function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
}

export function scanSource(filePath: string, source: string): string[] {
  const cleaned = stripComments(source);
  const lines = cleaned.split('\n');
  const violations: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    for (const { label, pattern } of BANNED) {
      if (pattern.test(line)) {
        violations.push(`${filePath}:${i + 1}: banned ${label}`);
      }
    }
  }
  return violations;
}

function collectFiles(dirPath: string): string[] {
  const out: string[] = [];
  if (!existsSync(dirPath)) {
    return out;
  }
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full));
    } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.js'))) {
      out.push(full);
    }
  }
  return out;
}

describe('determinism scan (A3, TDD 1.5.1)', () => {
  it('no banned function appears in worldgen, vendor or core noise/math/rng', () => {
    const files: string[] = [];
    for (const dir of SCAN_DIRS) {
      files.push(...collectFiles(join(REPO_ROOT, dir)));
    }
    for (const file of SCAN_FILES) {
      const full = join(REPO_ROOT, file);
      if (existsSync(full)) {
        files.push(full);
      }
    }

    const repoRelative = files.map((full) => relative(REPO_ROOT, full).replaceAll('\\', '/'));
    expect(repoRelative).toContain('src/vendor/simplex-noise/simplex-noise.ts');
    for (const file of SCAN_FILES) {
      expect(repoRelative).toContain(file);
    }

    const violations: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const full = files[i];
      const rel = repoRelative[i];
      if (full === undefined || rel === undefined) {
        continue;
      }
      violations.push(...scanSource(rel, readFileSync(full, 'utf8')));
    }
    expect(violations).toEqual([]);
  });

  it('scanner reports Math.sin fed to it (positive self-test)', () => {
    const violations = scanSource('inline.ts', 'export const x = Math.sin(1);\n');
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.join('\n')).toContain('inline.ts:1');
    expect(violations.join('\n')).toContain('Math.sin');
  });

  it('scanner ignores banned names inside comments', () => {
    const violations = scanSource('inline.ts', '// Math.sin(1)\nconst x = 1; /* Math.random() */\n');
    expect(violations).toEqual([]);
  });
});
