export type BiomeType =
  | 'ocean'
  | 'shoals'
  | 'wetland'
  | 'plains'
  | 'forest'
  | 'steppe'
  | 'desert'
  | 'tundra'
  | 'alpine';

export type OverlayMode =
  | 'biome'
  | 'elevation'
  | 'temperature'
  | 'fertility'
  | 'resources'
  | 'borders';

export type EventSeverity = 'low' | 'medium' | 'high';
export type SettlementTier = 'hamlet' | 'town' | 'city';

export interface WorldConfig {
  seed: number;
  width: number;
  height: number;
  seaLevel: number;
  climateHarshness: number;
  fertility: number;
  resourceAbundance: number;
  riverDensity: number;
}

export interface SimulationConfig {
  world: WorldConfig;
  initialSettlementCount: number;
  maxYears: number;
  growthRate: number;
  satelliteThreshold: number;
  minimumSettlementSpacing: number;
  tradeAffinity: number;
  roadBuildRate: number;
  aggression: number;
  collapsePressure: number;
  simulationSpeed: number;
}

export interface ScenarioPreset {
  id: string;
  name: string;
  description: string;
  config: Partial<WorldConfig>;
}

export interface ResourceNode {
  x: number;
  y: number;
  richness: number;
}

export interface RoadEdge {
  id: string;
  fromSettlementId: string;
  toSettlementId: string;
  strength: number;
  tradeVolume: number;
  progress: number;
  path: Array<{ x: number; y: number }>;
}

export interface Settlement {
  id: string;
  name: string;
  civilizationId: string;
  x: number;
  y: number;
  foundedYear: number;
  population: number;
  carryingCapacity: number;
  tier: SettlementTier;
}

export interface Civilization {
  id: string;
  name: string;
  color: string;
  aggression: number;
  capitalSettlementId: string;
  settlementIds: string[];
}

export interface Conflict {
  id: string;
  attackerCivilizationId: string;
  defenderCivilizationId: string;
  untilYear: number;
}

export interface TimelineEvent {
  id: string;
  year: number;
  type: string;
  description: string;
  severity: EventSeverity;
}

export interface BiomeCell {
  x: number;
  y: number;
  elevation: number;
  temperature: number;
  moisture: number;
  fertility: number;
  resourceRichness: number;
  riverStrength: number;
  isWater: boolean;
  biome: BiomeType;
}

export interface WorldSummary {
  waterCoverage: number;
  averageElevation: number;
  averageFertility: number;
  riverTiles: number;
  highestPeak: number;
  signature: string;
  dominantBiomeLabel: string;
}

export interface GeneratedWorld {
  config: WorldConfig;
  cells: BiomeCell[];
  summary: WorldSummary;
}

export interface InfluenceCell {
  x: number;
  y: number;
  ownerCivilizationId: string | null;
  rivalCivilizationId: string | null;
  contested: boolean;
  warZone: boolean;
}

export interface Ruin {
  id: string;
  name: string;
  x: number;
  y: number;
  formerCivilizationId: string;
  abandonedYear: number;
}

export interface SimulationState {
  year: number;
  maxYear: number;
  world: GeneratedWorld;
  civilizations: Civilization[];
  conflicts: Conflict[];
  influenceMap: InfluenceCell[];
  ruins: Ruin[];
  settlements: Settlement[];
  roads: RoadEdge[];
  events: TimelineEvent[];
  totalPopulation: number;
}

export interface SimulationSnapshot {
  year: number;
  worldSignature: string;
  population: number;
  civilizationCount: number;
  settlementCount: number;
  tradeVolume: number;
  contestedTiles: number;
  activeWars: number;
  ruinCount: number;
}
