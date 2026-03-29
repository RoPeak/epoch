import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG } from './config';
import { generateWorld } from './world';

describe('generateWorld', () => {
  it('is deterministic for the same seed and config', () => {
    const first = generateWorld(DEFAULT_WORLD_CONFIG);
    const second = generateWorld(DEFAULT_WORLD_CONFIG);

    expect(first.summary.signature).toBe(second.summary.signature);
    expect(first.cells.slice(0, 25)).toEqual(second.cells.slice(0, 25));
  });

  it('changes when the seed changes', () => {
    const first = generateWorld(DEFAULT_WORLD_CONFIG);
    const second = generateWorld({
      ...DEFAULT_WORLD_CONFIG,
      seed: DEFAULT_WORLD_CONFIG.seed + 1,
    });

    expect(first.summary.signature).not.toBe(second.summary.signature);
  });

  it('keeps world statistics inside sensible bounds', () => {
    const world = generateWorld(DEFAULT_WORLD_CONFIG);

    expect(world.cells).toHaveLength(DEFAULT_WORLD_CONFIG.width * DEFAULT_WORLD_CONFIG.height);
    expect(world.summary.waterCoverage).toBeGreaterThan(0.12);
    expect(world.summary.waterCoverage).toBeLessThan(0.72);
    expect(world.summary.riverTiles).toBeGreaterThan(20);
    expect(world.summary.averageFertility).toBeGreaterThanOrEqual(0);
    expect(world.summary.averageFertility).toBeLessThanOrEqual(1);

    for (const cell of world.cells) {
      expect(cell.elevation).toBeGreaterThanOrEqual(0);
      expect(cell.elevation).toBeLessThanOrEqual(1);
      expect(cell.temperature).toBeGreaterThanOrEqual(0);
      expect(cell.temperature).toBeLessThanOrEqual(1);
      expect(cell.fertility).toBeGreaterThanOrEqual(0);
      expect(cell.fertility).toBeLessThanOrEqual(1);
      expect(cell.resourceRichness).toBeGreaterThanOrEqual(0);
      expect(cell.resourceRichness).toBeLessThanOrEqual(1);
    }
  });
});
