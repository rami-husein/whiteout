// Minimal visual pace beads (TDD P3.3, P3-T09). A row of 10 circles under the
// compass: one lights per chime, resets after 10. Greys only; lit beads are
// filled and unlit beads are hollow (not colour-only). Settings toggle comes
// in Phase 7; for now ?beads=1 forces them on and audio failure enables them.

import './beads.css';

export const PACE_BEAD_COUNT = 10;

/** Number of lit beads for a 1-based chime count (0 if no chime yet). */
export function beadsLit(chimeCount: number): number {
  if (!Number.isFinite(chimeCount) || chimeCount <= 0) return 0;
  return ((Math.floor(chimeCount) - 1) % PACE_BEAD_COUNT) + 1;
}

export interface PaceBeads {
  setEnabled(on: boolean): void;
  onChime(index: number): void;
  destroy(): void;
}

export function createPaceBeads(parent: HTMLElement): PaceBeads {
  const root = document.createElement('div');
  root.id = 'pace-beads';
  root.className = 'pace-beads';
  root.setAttribute('aria-hidden', 'true');
  root.hidden = true;

  const beads: HTMLSpanElement[] = [];
  for (let i = 0; i < PACE_BEAD_COUNT; i++) {
    const bead = document.createElement('span');
    bead.className = 'pace-bead';
    root.append(bead);
    beads.push(bead);
  }
  parent.append(root);
  let enabled = false;

  function render(lit: number): void {
    for (let i = 0; i < beads.length; i++) {
      const bead = beads[i];
      if (bead === undefined) continue;
      const isLit = i < lit;
      bead.classList.toggle('pace-bead--lit', isLit);
      bead.dataset.lit = isLit ? '1' : '0';
    }
    root.dataset.lit = String(lit);
  }

  render(0);

  function setEnabled(on: boolean): void {
    enabled = on;
    root.hidden = !on;
  }

  function onChime(index: number): void {
    if (!enabled) {
      // Keep state in sync so enabling later reflects the latest chime.
      render(beadsLit(index));
      return;
    }
    render(beadsLit(index));
  }

  function destroy(): void {
    root.remove();
  }

  return { setEnabled, onChime, destroy };
}
