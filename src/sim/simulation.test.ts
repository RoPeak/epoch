import { describe, expect, it } from 'vitest';
import { DEFAULT_SIMULATION_CONFIG, DEFAULT_WORLD_CONFIG } from './config';
import { createSimulation, snapshotSimulation, stepSimulation } from './simulation';
import { generateWorld } from './world';

describe('simulation', () => {
  it('creates deterministic founding settlements', () => {
    const world = generateWorld(DEFAULT_WORLD_CONFIG);
    const first = createSimulation(world, DEFAULT_SIMULATION_CONFIG);
    const second = createSimulation(world, DEFAULT_SIMULATION_CONFIG);

    expect(first.settlements).toEqual(second.settlements);
    expect(first.civilizations).toEqual(second.civilizations);
    expect(first.events).toEqual(second.events);
  });

  it('grows settlements over time', () => {
    const world = generateWorld(DEFAULT_WORLD_CONFIG);
    let state = createSimulation(world, DEFAULT_SIMULATION_CONFIG);
    const initialPopulation = state.totalPopulation;

    for (let year = 0; year < 30; year += 1) {
      state = stepSimulation(state, DEFAULT_SIMULATION_CONFIG);
    }

    expect(state.year).toBe(30);
    expect(state.totalPopulation).toBeGreaterThan(initialPopulation);
    expect(state.settlements.length).toBeGreaterThanOrEqual(DEFAULT_SIMULATION_CONFIG.initialSettlementCount);
  });

  it('captures snapshot metrics for the current state', () => {
    const world = generateWorld(DEFAULT_WORLD_CONFIG);
    const state = createSimulation(world, DEFAULT_SIMULATION_CONFIG);
    const snapshot = snapshotSimulation(state);

    expect(snapshot.worldSignature).toBe(world.summary.signature);
    expect(snapshot.settlementCount).toBe(state.settlements.length);
    expect(snapshot.population).toBe(state.totalPopulation);
    expect(snapshot.tradeVolume).toBeGreaterThanOrEqual(0);
    expect(snapshot.ruinCount).toBe(0);
  });

  it('builds road links that increase trade over time', () => {
    const world = generateWorld(DEFAULT_WORLD_CONFIG);
    let state = createSimulation(world, DEFAULT_SIMULATION_CONFIG);

    for (let year = 0; year < 12; year += 1) {
      state = stepSimulation(state, DEFAULT_SIMULATION_CONFIG);
    }

    expect(state.roads.length).toBeGreaterThan(0);
    expect(state.roads.some((road) => road.progress > 0.5)).toBe(true);
    expect(snapshotSimulation(state).tradeVolume).toBeGreaterThan(0);
  });

  it('creates territories and can trigger conflict over time', () => {
    const world = generateWorld(DEFAULT_WORLD_CONFIG);
    let state = createSimulation(world, {
      ...DEFAULT_SIMULATION_CONFIG,
      aggression: 0.9,
      maxYears: 160,
    });

    for (let year = 0; year < 80; year += 1) {
      state = stepSimulation(state, {
        ...DEFAULT_SIMULATION_CONFIG,
        aggression: 0.9,
        maxYears: 160,
      });
    }

    const snapshot = snapshotSimulation(state);
    expect(state.civilizations.length).toBeGreaterThan(0);
    expect(snapshot.contestedTiles).toBeGreaterThan(0);
    expect(state.influenceMap.some((cell) => cell.ownerCivilizationId !== null)).toBe(true);
  });

  it('can produce ruins under sustained collapse pressure', () => {
    const world = generateWorld(DEFAULT_WORLD_CONFIG);
    let state = createSimulation(world, {
      ...DEFAULT_SIMULATION_CONFIG,
      aggression: 0.92,
      collapsePressure: 0.95,
      maxYears: 220,
    });

    for (let year = 0; year < 140; year += 1) {
      state = stepSimulation(state, {
        ...DEFAULT_SIMULATION_CONFIG,
        aggression: 0.92,
        collapsePressure: 0.95,
        maxYears: 220,
      });
    }

    const snapshot = snapshotSimulation(state);
    expect(snapshot.ruinCount).toBeGreaterThan(0);
    expect(state.ruins.length).toBe(snapshot.ruinCount);
    expect(state.events.some((event) => event.type === 'collapse')).toBe(true);
  });
});
