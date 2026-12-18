import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const MAP_DIR = join(REPO_ROOT, 'src/ui/map');
const RENDERER_PATH = join(MAP_DIR, 'renderer.ts');
const FORBIDDEN_PARAM = /pos|player|sim|view\.pos|SimView/i;

interface ParamList {
  label: string;
  params: string;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

function extractExportedParamLists(source: string): ParamList[] {
  const clean = stripComments(source);
  const lists: ParamList[] = [];

  const fnPattern =
    /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(([^)]*)\)/g;
  for (let m = fnPattern.exec(clean); m !== null; m = fnPattern.exec(clean)) {
    lists.push({ label: `function ${m[1]}`, params: m[2] ?? '' });
  }

  const ifacePattern = /export\s+interface\s+([A-Za-z_$][\w$]*)\s*\{([\s\S]*?)\n\}/g;
  for (let im = ifacePattern.exec(clean); im !== null; im = ifacePattern.exec(clean)) {
    const ifaceName = im[1] ?? '';
    const body = im[2] ?? '';
    const methodPattern = /^\s*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*:/gm;
    for (let mm = methodPattern.exec(body); mm !== null; mm = methodPattern.exec(body)) {
      lists.push({ label: `${ifaceName}.${mm[1]}`, params: mm[2] ?? '' });
    }
  }
  return lists;
}

function identifiersIn(params: string): string[] {
  // Split at top-level commas so nested generics do not confuse the scan.
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < params.length; i++) {
    const ch = params[i];
    if (ch === '(' || ch === '[' || ch === '{' || ch === '<') depth++;
    else if (ch === ')' || ch === ']' || ch === '}' || ch === '>') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(params.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(params.slice(start));
  const out: string[] = [];
  for (const part of parts) {
    const text = part.trim();
    if (text.length === 0) continue;
    const tokens = text.match(/[A-Za-z_$][\w$]*/g) ?? [];
    for (const token of tokens) {
      out.push(token);
    }
  }
  return out;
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

function extractImportSpecifiers(source: string): string[] {
  const clean = stripComments(source);
  const patterns = [
    /(?:^|[\n;])\s*(?:import|export)\s+(?:type\s+)?[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /(?:^|[\n;])\s*import\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  const found: string[] = [];
  for (const pattern of patterns) {
    for (let m = pattern.exec(clean); m !== null; m = pattern.exec(clean)) {
      const spec = m[1];
      if (spec !== undefined) found.push(spec);
    }
  }
  return found;
}

describe('map renderer isolation (P2-A4, P2-T07)', () => {
  it('exported renderer functions and methods have no player/sim/pos parameter', () => {
    const source = readFileSync(RENDERER_PATH, 'utf8');
    const lists = extractExportedParamLists(source);
    const labels = lists.map((l) => l.label);
    expect(labels).toContain('function createMapRenderer');
    expect(labels).toContain('MapRenderer.render');
    expect(labels).toContain('MapRenderer.screenToWorld');
    expect(labels).toContain('MapRenderer.worldToScreen');
    expect(labels).toContain('MapRenderer.placedLabels');

    const violations: string[] = [];
    for (const list of lists) {
      const identifiers = identifiersIn(list.params);
      for (const ident of identifiers) {
        if (ident === 'MapView') continue;
        if (FORBIDDEN_PARAM.test(ident)) {
          violations.push(`${list.label}: parameter identifier "${ident}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('catches a forbidden parameter when fed through the parser', () => {
    const fake = 'export function bad(playerPos: MapView, sim: unknown): void {}\n';
    const lists = extractExportedParamLists(fake);
    expect(lists.length).toBe(1);
    const idents = identifiersIn(lists[0]?.params ?? '');
    expect(idents.some((id) => id !== 'MapView' && FORBIDDEN_PARAM.test(id))).toBe(true);
  });

  it('src/ui/map imports nothing from core/sim or contracts/sim', () => {
    const violations: string[] = [];
    const files = walkTsFiles(MAP_DIR);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const repoRel = relative(REPO_ROOT, file).replaceAll('\\', '/');
      const source = readFileSync(file, 'utf8');
      for (const spec of extractImportSpecifiers(source)) {
        if (/core\/sim|contracts\/sim/.test(spec)) {
          violations.push(`${repoRel} -> ${spec}`);
          continue;
        }
        if (spec.startsWith('.')) {
          const target = posix.normalize(posix.join(dirname(repoRel), spec));
          if (target.startsWith('src/core/sim') || target.startsWith('src/contracts/sim')) {
            violations.push(`${repoRel} -> ${spec} (${target})`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
