import { describe, it } from 'vitest';
import { runHydrologyFile } from './hydrologyStats';

describe('P2-A1 hydrology (stat seeds 20-29)', () => {
  it('all 10 seeds satisfy TDD P2-A1 hydrology limits', () => {
    runHydrologyFile(2);
  }, 600000);
});
