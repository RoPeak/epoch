import { mulberry32 } from './rng';
import { buildRoads } from './roads';
import {
  computeInfluenceMap,
  evolveConflicts,
  regroupCivilizations,
  resolveConflicts,
  seedCivilizations,
} from './civilizations';
import type {
  BiomeCell,
  Civilization,
  GeneratedWorld,
  Ruin,
  Settlement,
  SettlementTier,
  SimulationConfig,
  SimulationSnapshot,
  SimulationState,
  TimelineEvent,
} from './types';

const SETTLEMENT_NAMES = [
  'Aurel',
  'Bracken',
  'Caerwyn',
  'Dunmere',
  'Eldhollow',
  'Fallowrest',
  'Glenfall',
  'Highmere',
  'Ironvale',
  'Juniper',
  'Kingsbarrow',
  'Larkspur',
  'Moonfen',
  'Northreach',
  'Oakwake',
  'Pineharbor',
];

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function distanceSquared(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function settlementTier(population: number): SettlementTier {
  if (population >= 280) {
    return 'city';
  }

  if (population >= 130) {
    return 'town';
  }

  return 'hamlet';
}

function buildEvent(
  id: string,
  year: number,
  type: string,
  description: string,
  severity: TimelineEvent['severity'],
): TimelineEvent {
  return { id, year, type, description, severity };
}

function civilizationName(civilizations: Civilization[], id: string) {
  return civilizations.find((civilization) => civilization.id === id)?.name ?? 'Unknown Realm';
}

function candidateScore(cell: BiomeCell) {
  if (cell.isWater) {
    return -1;
  }

  return cell.fertility * 0.5 + clamp(cell.resourceRichness * 0.3) + clamp(cell.riverStrength / 3, 0, 1) * 0.2;
}

function pickFoundingSites(world: GeneratedWorld, config: SimulationConfig) {
  const minDistanceSquared = config.minimumSettlementSpacing * config.minimumSettlementSpacing;
  const ranked = [...world.cells]
    .filter((cell) => !cell.isWater)
    .sort((left, right) => candidateScore(right) - candidateScore(left));
  const selected: BiomeCell[] = [];

  for (const cell of ranked) {
    if (selected.length >= config.initialSettlementCount) {
      break;
    }

    if (selected.every((other) => distanceSquared(cell, other) >= minDistanceSquared)) {
      selected.push(cell);
    }
  }

  return selected;
}

function createSettlement(seed: number, cell: BiomeCell, index: number): Settlement {
  const baseCapacity =
    120 + Math.round(cell.fertility * 180 + cell.resourceRichness * 140 + cell.riverStrength * 22);

  return {
    id: `settlement-${seed}-${index}`,
    name: `${SETTLEMENT_NAMES[index % SETTLEMENT_NAMES.length]} ${index + 1}`,
    civilizationId: '',
    x: cell.x,
    y: cell.y,
    foundedYear: 0,
    population: Math.round(42 + cell.fertility * 34 + cell.resourceRichness * 18),
    carryingCapacity: baseCapacity,
    tier: 'hamlet',
  };
}

function settlementCapacity(cell: BiomeCell) {
  return 90 + Math.round(cell.fertility * 220 + cell.resourceRichness * 120 + cell.riverStrength * 20);
}

function totalPopulation(settlements: Settlement[]) {
  return settlements.reduce((sum, settlement) => sum + settlement.population, 0);
}

function totalTradeVolume(roads: SimulationState['roads']) {
  return roads.reduce((sum, road) => sum + road.tradeVolume, 0);
}

function totalRuins(ruins: Ruin[]) {
  return ruins.length;
}

function nearestDistance(cell: BiomeCell, settlements: Settlement[]) {
  let nearest = Number.POSITIVE_INFINITY;

  for (const settlement of settlements) {
    nearest = Math.min(nearest, distanceSquared(cell, settlement));
  }

  return nearest;
}

function pickSatelliteSite(
  world: GeneratedWorld,
  settlements: Settlement[],
  ruins: Ruin[],
  origin: Settlement,
  seed: number,
) {
  const random = mulberry32(seed + origin.x * 31 + origin.y * 17 + settlements.length * 13);

  const candidates = world.cells
    .filter((cell) => {
      if (cell.isWater) {
        return false;
      }

      const dx = cell.x - origin.x;
      const dy = cell.y - origin.y;
      const radius = Math.sqrt(dx * dx + dy * dy);
      return radius >= 5 && radius <= 16;
    })
    .map((cell) => ({
      cell,
      score:
        candidateScore(cell) * 0.7 +
        clamp(nearestDistance(cell, settlements) / 140, 0, 1) * 0.3 +
        ruins.filter((ruin) => Math.abs(ruin.x - cell.x) + Math.abs(ruin.y - cell.y) <= 4).length * 0.08 +
        random() * 0.08,
    }))
    .sort((left, right) => right.score - left.score);

  return candidates[0]?.cell ?? null;
}

function updateCivilizations(civilizations: Civilization[], settlements: Settlement[]) {
  return regroupCivilizations(civilizations, settlements);
}

function civilizationStress(
  civilization: Civilization,
  settlements: Settlement[],
  conflicts: SimulationState['conflicts'],
  config: SimulationConfig,
) {
  const owned = settlements.filter((settlement) => settlement.civilizationId === civilization.id);
  const totalPopulation = owned.reduce((sum, settlement) => sum + settlement.population, 0);
  const totalCapacity = owned.reduce((sum, settlement) => sum + settlement.carryingCapacity, 0);
  const warLoad = conflicts.filter(
    (conflict) =>
      conflict.attackerCivilizationId === civilization.id ||
      conflict.defenderCivilizationId === civilization.id,
  ).length;
  const overextension = Math.max(0, owned.length - 3) * 0.12;
  const crowding = totalCapacity === 0 ? 0 : Math.max(0, totalPopulation / totalCapacity - 0.82);
  return config.collapsePressure * (overextension + crowding * 1.4 + warLoad * 0.16);
}

function collapseCivilizations(
  settlements: Settlement[],
  civilizations: Civilization[],
  conflicts: SimulationState['conflicts'],
  ruins: Ruin[],
  year: number,
  config: SimulationConfig,
) {
  const nextSettlements = settlements.map((settlement) => ({ ...settlement }));
  const nextRuins = [...ruins];
  const events: TimelineEvent[] = [];

  for (const civilization of civilizations) {
    const stress = civilizationStress(civilization, nextSettlements, conflicts, config);

    if (stress < 0.58 || year % 9 !== 0) {
      continue;
    }

    const vulnerable = nextSettlements
      .filter((settlement) => settlement.civilizationId === civilization.id)
      .sort((left, right) => left.population - right.population)[0];

    if (!vulnerable) {
      continue;
    }

    nextRuins.push({
      id: `ruin-${vulnerable.id}-${year}`,
      name: vulnerable.name,
      x: vulnerable.x,
      y: vulnerable.y,
      formerCivilizationId: civilization.id,
      abandonedYear: year,
    });

    const index = nextSettlements.findIndex((settlement) => settlement.id === vulnerable.id);
    if (index >= 0) {
      nextSettlements.splice(index, 1);
    }

    events.push(
      buildEvent(
        `collapse-${civilization.id}-${vulnerable.id}-${year}`,
        year,
        'collapse',
        `${vulnerable.name} falls into ruin as ${civilization.name} buckles under strain.`,
        'high',
      ),
    );
  }

  return {
    settlements: nextSettlements,
    ruins: nextRuins,
    events,
  };
}

export function createSimulation(world: GeneratedWorld, config: SimulationConfig): SimulationState {
  const foundingSites = pickFoundingSites(world, config);
  const seeded = seedCivilizations(
    foundingSites.map((cell, index) => createSettlement(world.config.seed, cell, index)),
    config.aggression,
  );
  const settlements = seeded.settlements;
  const civilizations = seeded.civilizations;
  const roads = buildRoads(world, settlements, [], config);
  const conflicts = evolveConflicts(
    settlements,
    civilizations,
    computeInfluenceMap(world, settlements, []),
    [],
    0,
  );
  const influenceMap = computeInfluenceMap(world, settlements, conflicts);
  const events = settlements.map((settlement, index) =>
    buildEvent(
      `founding-${settlement.id}`,
      0,
      'founding',
      `${settlement.name} is founded near fertile land and fresh water.`,
      index < 2 ? 'medium' : 'low',
    ),
  );

  return {
    year: 0,
    maxYear: config.maxYears,
    world,
    civilizations,
    conflicts,
    influenceMap,
    ruins: [],
    settlements,
    roads,
    events,
    totalPopulation: totalPopulation(settlements),
  };
}

export function stepSimulation(state: SimulationState, config: SimulationConfig): SimulationState {
  if (state.year >= state.maxYear) {
    return state;
  }

  const nextYear = state.year + 1;
  const nextSettlements = state.settlements.map((settlement) => ({ ...settlement }));
  const nextEvents = [...state.events];
  const spawnedSettlements: Settlement[] = [];
  const tradeBySettlement = new Map<string, number>();

  for (const road of state.roads) {
    tradeBySettlement.set(
      road.fromSettlementId,
      (tradeBySettlement.get(road.fromSettlementId) ?? 0) + road.tradeVolume,
    );
    tradeBySettlement.set(
      road.toSettlementId,
      (tradeBySettlement.get(road.toSettlementId) ?? 0) + road.tradeVolume,
    );
  }

  for (const settlement of nextSettlements) {
    const cell = state.world.cells[settlement.y * state.world.config.width + settlement.x];
    const tradeBonus = clamp((tradeBySettlement.get(settlement.id) ?? 0) / 140, 0, 0.34);
    const localGrowthRate =
      config.growthRate *
      (0.7 +
        cell.fertility * 0.55 +
        cell.resourceRichness * 0.28 +
        clamp(cell.riverStrength / 3.5) +
        tradeBonus);
    const pressure = 1 - settlement.population / settlement.carryingCapacity;
    const growth = Math.max(1, Math.round(settlement.population * localGrowthRate * clamp(pressure, 0.05, 1)));

    settlement.population = Math.min(
      settlement.carryingCapacity + Math.round((tradeBySettlement.get(settlement.id) ?? 0) * 0.18),
      settlement.population + growth,
    );

    const nextTier = settlementTier(settlement.population);
    if (nextTier !== settlement.tier) {
      settlement.tier = nextTier;
      nextEvents.push(
        buildEvent(
          `tier-${settlement.id}-${nextYear}`,
          nextYear,
          'upgrade',
          `${settlement.name} grows into a ${nextTier}.`,
          nextTier === 'city' ? 'high' : 'medium',
        ),
      );
    }

    if (
      settlement.population >= config.satelliteThreshold &&
      nextYear % 18 === 0 &&
      nextSettlements.length + spawnedSettlements.length < 18
    ) {
      const site = pickSatelliteSite(
        state.world,
        [...nextSettlements, ...spawnedSettlements],
        state.ruins,
        settlement,
        state.world.config.seed + nextYear,
      );

      if (site) {
        spawnedSettlements.push({
          id: `settlement-${state.world.config.seed}-${nextYear}-${spawnedSettlements.length}`,
          name: `${settlement.name} Reach`,
          civilizationId: settlement.civilizationId,
          x: site.x,
          y: site.y,
          foundedYear: nextYear,
          population: Math.round(36 + site.fertility * 28),
          carryingCapacity: settlementCapacity(site),
          tier: 'hamlet',
        });
        settlement.population = Math.max(60, Math.round(settlement.population * 0.82));
        nextEvents.push(
          buildEvent(
            `satellite-${settlement.id}-${nextYear}`,
            nextYear,
            state.ruins.some((ruin) => Math.abs(ruin.x - site.x) + Math.abs(ruin.y - site.y) <= 2) ?
              'recolonization'
            : 'expansion',
            state.ruins.some((ruin) => Math.abs(ruin.x - site.x) + Math.abs(ruin.y - site.y) <= 2) ?
              `${settlement.name} reclaims an older corridor and settles near ancient ruins.`
            : `${settlement.name} establishes a satellite settlement on a new frontier.`,
            'medium',
          ),
        );
      }
    }
  }

  let settlements = [...nextSettlements, ...spawnedSettlements];
  let ruins = [...state.ruins];
  let civilizations = updateCivilizations(state.civilizations, settlements);
  const roads = buildRoads(state.world, settlements, state.roads, config);

  for (const road of roads) {
    if (road.progress >= 1 && !state.roads.find((existing) => existing.id === road.id && existing.progress >= 1)) {
      const origin = settlements.find((settlement) => settlement.id === road.fromSettlementId);
      const destination = settlements.find((settlement) => settlement.id === road.toSettlementId);

      if (origin && destination) {
        nextEvents.push(
          buildEvent(
            `road-${road.id}-${nextYear}`,
            nextYear,
            'trade',
            `A reliable road links ${origin.name} and ${destination.name}, strengthening regional trade.`,
            'medium',
          ),
        );
      }
    }
  }

  let conflicts = evolveConflicts(
    settlements,
    civilizations,
    computeInfluenceMap(state.world, settlements, state.conflicts),
    state.conflicts,
    nextYear,
  );
  const startedConflicts = conflicts.filter(
    (conflict) => !state.conflicts.some((existingConflict) => existingConflict.id === conflict.id),
  );

  for (const conflict of startedConflicts) {
    nextEvents.push(
      buildEvent(
        `war-start-${conflict.id}-${nextYear}`,
        nextYear,
        'war-start',
        `${civilizationName(civilizations, conflict.attackerCivilizationId)} and ${civilizationName(
          civilizations,
          conflict.defenderCivilizationId,
        )} enter open war along the frontier.`,
        'high',
      ),
    );
  }

  const conflictOutcome = resolveConflicts(settlements, civilizations, conflicts, nextYear);
  settlements = conflictOutcome.settlements;
  civilizations = updateCivilizations(civilizations, settlements);
  conflicts = conflicts.filter((conflict) =>
    civilizations.some((civilization) => civilization.id === conflict.attackerCivilizationId) &&
    civilizations.some((civilization) => civilization.id === conflict.defenderCivilizationId),
  );
  const collapseOutcome = collapseCivilizations(
    settlements,
    civilizations,
    conflicts,
    ruins,
    nextYear,
    config,
  );
  settlements = collapseOutcome.settlements;
  ruins = collapseOutcome.ruins;
  const survivingCivilizations = updateCivilizations(civilizations, settlements);
  const destroyedCivilizations = civilizations.filter(
    (civilization) =>
      !survivingCivilizations.some((survivingCivilization) => survivingCivilization.id === civilization.id),
  );

  for (const civilization of destroyedCivilizations) {
    nextEvents.push(
      buildEvent(
        `civilization-falls-${civilization.id}-${nextYear}`,
        nextYear,
        'civilization-falls',
        `${civilization.name} disappears from the map after losing its final settlement.`,
        'high',
      ),
    );
  }

  civilizations = survivingCivilizations;
  const influenceMap = computeInfluenceMap(state.world, settlements, conflicts);
  nextEvents.push(...conflictOutcome.events);
  nextEvents.push(...collapseOutcome.events);

  return {
    ...state,
    year: nextYear,
    civilizations,
    conflicts,
    influenceMap,
    ruins,
    settlements,
    roads,
    events: nextEvents.slice(-40),
    totalPopulation: totalPopulation(settlements),
  };
}

export function snapshotSimulation(state: SimulationState): SimulationSnapshot {
  return {
    year: state.year,
    worldSignature: state.world.summary.signature,
    population: state.totalPopulation,
    civilizationCount: state.civilizations.length,
    settlementCount: state.settlements.length,
    tradeVolume: totalTradeVolume(state.roads),
    contestedTiles: state.influenceMap.filter((cell) => cell.contested).length,
    activeWars: state.conflicts.length,
    ruinCount: totalRuins(state.ruins),
  };
}
