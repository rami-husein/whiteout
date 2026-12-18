import { worldHashes } from '../core/worldgen/hash';
import { loadWorld } from './worldClient';

declare global {
  interface Window {
    __whiteout?: Record<string, unknown>;
  }
}

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app element');
}
const heading = document.createElement('h1');
heading.textContent = 'WHITEOUT';
app.append(heading);

if (new URLSearchParams(location.search).get('debug') === '1' || import.meta.env.MODE === 'test') {
  window.__whiteout = {
    ...(window.__whiteout ?? {}),
    worldHashes: async (seed: string) => worldHashes(await loadWorld(seed)),
  };
}
