// Debug gate (TDD 1.8): window.__whiteout exists only with ?debug=1 or test mode.

export function isDebugEnabled(): boolean {
  if (import.meta.env.MODE === 'test') return true;
  if (typeof location === 'undefined') return false;
  return new URLSearchParams(location.search).get('debug') === '1';
}
