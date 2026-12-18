import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const LAYERS = ['contracts', 'core', 'vendor', 'render', 'audio', 'ui', 'platform', 'app'] as const;
type Layer = (typeof LAYERS)[number];

const ALLOWED: Record<Layer, readonly Layer[]> = {
  contracts: ['contracts'],
  vendor: ['vendor'],
  core: ['core', 'contracts', 'vendor'],
  render: ['render', 'core', 'contracts'],
  audio: ['audio', 'core', 'contracts'],
  ui: ['ui', 'core', 'contracts'],
  platform: ['platform', 'contracts'],
  app: LAYERS,
};

const NO_BARE_IMPORTS: readonly Layer[] = ['contracts', 'core', 'vendor', 'platform'];
const THREE_ALLOWED: readonly Layer[] = ['render', 'app'];

const IMPORT_PATTERNS = [
  /(?:^|[\n;])\s*(?:import|export)\s+(?:type\s+)?[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
  /(?:^|[\n;])\s*import\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

function extractSpecifiers(source: string): string[] {
  const found: string[] = [];
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(source); match !== null; match = pattern.exec(source)) {
      const specifier = match[1];
      if (specifier !== undefined) {
        found.push(specifier);
      }
    }
  }
  return found;
}

function layerOf(filePath: string): Layer | null {
  const parts = filePath.split('/');
  if (parts[0] !== 'src' || parts.length < 3) {
    return null;
  }
  return (LAYERS as readonly string[]).includes(parts[1] ?? '') ? (parts[1] as Layer) : null;
}

function checkImports(files: Map<string, string>): string[] {
  const violations: string[] = [];

  for (const [rawPath, source] of files) {
    const filePath = rawPath.replaceAll('\\', '/');
    if (!filePath.endsWith('.ts')) {
      continue;
    }
    const sourceLayer = layerOf(filePath);
    if (!sourceLayer) {
      continue;
    }

    for (const specifier of extractSpecifiers(source)) {
      if (specifier.startsWith('.')) {
        const targetPath = posix.normalize(posix.join(dirname(filePath), specifier));
        const targetLayer = layerOf(targetPath);
        if (!targetLayer) {
          violations.push(`${filePath} -> ${specifier}: relative import resolves outside src/<layer>/ (${targetPath})`);
          continue;
        }
        if (!ALLOWED[sourceLayer].includes(targetLayer)) {
          violations.push(`${filePath} -> ${specifier}: ${sourceLayer} may not import from ${targetLayer}`);
        }
        continue;
      }

      if (!filePath.includes('/')) {
        continue;
      }

      const isThree = specifier === 'three' || specifier.startsWith('three/');
      if (isThree) {
        if (!THREE_ALLOWED.includes(sourceLayer)) {
          violations.push(`${filePath} -> ${specifier}: ${sourceLayer} may not import three`);
        }
        continue;
      }

      if (NO_BARE_IMPORTS.includes(sourceLayer)) {
        violations.push(`${filePath} -> ${specifier}: ${sourceLayer} may not import package "${specifier}"`);
      }
    }
  }

  return violations;
}

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe('layering rules (TDD 1.3)', () => {
  it('every import under src/ obeys the layer graph', () => {
    const files = new Map<string, string>();
    for (const absolutePath of walkTsFiles(join(REPO_ROOT, 'src'))) {
      const repoRelative = relative(REPO_ROOT, absolutePath).replaceAll('\\', '/');
      files.set(repoRelative, readFileSync(absolutePath, 'utf8'));
    }
    expect(files.size).toBeGreaterThan(0);
    expect(checkImports(files)).toEqual([]);
  });

  it('reports a forbidden import fed to the checker', () => {
    const fakeFiles = new Map<string, string>([
      ['src/core/bad.ts', "import { thing } from '../render/x';\nexport const v = thing;\n"],
    ]);
    const violations = checkImports(fakeFiles);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.join('\n')).toContain('src/core/bad.ts');
    expect(violations.join('\n')).toContain('../render/x');
  });
});
