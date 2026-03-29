import type { ScenarioPreset, SimulationConfig, WorldConfig } from './types';

export const DEFAULT_WORLD_CONFIG: WorldConfig = {
  seed: 104729,
  width: 96,
  height: 64,
  seaLevel: 0.43,
  climateHarshness: 0.54,
  fertility: 0.9,
  resourceAbundance: 0.88,
  riverDensity: 0.78,
};

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  world: DEFAULT_WORLD_CONFIG,
  initialSettlementCount: 5,
  maxYears: 480,
  growthRate: 0.055,
  satelliteThreshold: 210,
  minimumSettlementSpacing: 9,
  tradeAffinity: 0.82,
  roadBuildRate: 0.18,
  aggression: 0.56,
  collapsePressure: 0.58,
  simulationSpeed: 1,
};

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'balanced-basin',
    name: 'Balanced Basin',
    description: 'Moderate coasts, strong inland rivers, and even fertility.',
    config: {
      seed: 104729,
      seaLevel: 0.43,
      climateHarshness: 0.54,
      fertility: 0.9,
      resourceAbundance: 0.88,
      riverDensity: 0.78,
    },
  },
  {
    id: 'harsh-frontier',
    name: 'Harsh Frontier',
    description: 'Drier uplands, scarcer rivers, and tougher expansion corridors.',
    config: {
      seed: 221183,
      seaLevel: 0.39,
      climateHarshness: 0.81,
      fertility: 0.68,
      resourceAbundance: 0.84,
      riverDensity: 0.55,
    },
  },
  {
    id: 'green-archipelago',
    name: 'Green Archipelago',
    description: 'Higher seas, milder climate, and lush maritime terrain.',
    config: {
      seed: 809153,
      seaLevel: 0.56,
      climateHarshness: 0.34,
      fertility: 1.08,
      resourceAbundance: 0.95,
      riverDensity: 0.96,
    },
  },
];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeWorldConfig(config: WorldConfig): WorldConfig {
  return {
    seed: Math.max(0, Math.floor(config.seed)),
    width: Math.round(clamp(config.width, 56, 140) / 4) * 4,
    height: Math.round(clamp(config.height, 40, 96) / 4) * 4,
    seaLevel: clamp(config.seaLevel, 0.28, 0.62),
    climateHarshness: clamp(config.climateHarshness, 0.1, 1),
    fertility: clamp(config.fertility, 0.45, 1.25),
    resourceAbundance: clamp(config.resourceAbundance, 0.5, 1.3),
    riverDensity: clamp(config.riverDensity, 0.35, 1.4),
  };
}
