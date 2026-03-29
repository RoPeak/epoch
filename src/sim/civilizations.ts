import type {
  Civilization,
  Conflict,
  GeneratedWorld,
  InfluenceCell,
  Settlement,
  TimelineEvent,
} from './types';

const CIVILIZATION_NAMES = [
  'Amber Crown',
  'North Vale',
  'River Pact',
  'Stone March',
  'Sunreach',
  'Grey Banner',
  'Verdant League',
  'Ash Dominion',
];

const CIVILIZATION_COLORS = [
  'rgb(213 176 96)',
  'rgb(123 166 211)',
  'rgb(103 180 131)',
  'rgb(188 132 116)',
  'rgb(183 142 207)',
  'rgb(145 170 173)',
  'rgb(153 196 103)',
  'rgb(210 102 102)',
];

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function conflictId(a: string, b: string) {
  return [a, b].sort().join('::');
}

function findCivilization(civilizations: Civilization[], id: string) {
  return civilizations.find((civilization) => civilization.id === id) ?? null;
}

function civilizationPower(civilizationId: string, settlements: Settlement[], civilizations: Civilization[]) {
  const population = settlements
    .filter((settlement) => settlement.civilizationId === civilizationId)
    .reduce((sum, settlement) => sum + settlement.population, 0);
  const aggression = findCivilization(civilizations, civilizationId)?.aggression ?? 0.5;
  return population * (1 + aggression * 0.18);
}

export function seedCivilizations(settlements: Settlement[], aggression: number) {
  const civilizations: Civilization[] = [];
  const assignedSettlements = settlements.map((settlement, index) => {
    const civilizationId = `civilization-${index}`;
    civilizations.push({
      id: civilizationId,
      name: CIVILIZATION_NAMES[index % CIVILIZATION_NAMES.length],
      color: CIVILIZATION_COLORS[index % CIVILIZATION_COLORS.length],
      aggression,
      capitalSettlementId: settlement.id,
      settlementIds: [settlement.id],
    });

    return {
      ...settlement,
      civilizationId,
    };
  });

  return {
    civilizations,
    settlements: assignedSettlements,
  };
}

export function regroupCivilizations(existing: Civilization[], settlements: Settlement[]) {
  return existing
    .map((civilization) => {
      const settlementIds = settlements
        .filter((settlement) => settlement.civilizationId === civilization.id)
        .map((settlement) => settlement.id);

      if (settlementIds.length === 0) {
        return null;
      }

      return {
        ...civilization,
        settlementIds,
        capitalSettlementId:
          settlementIds.includes(civilization.capitalSettlementId) ?
            civilization.capitalSettlementId
          : settlementIds[0],
      };
    })
    .filter((civilization): civilization is Civilization => civilization !== null);
}

export function computeInfluenceMap(
  world: GeneratedWorld,
  settlements: Settlement[],
  conflicts: Conflict[],
) {
  const conflictPairs = new Set(
    conflicts.map((conflict) => conflictId(conflict.attackerCivilizationId, conflict.defenderCivilizationId)),
  );
  const influenceMap: InfluenceCell[] = [];

  for (const cell of world.cells) {
    if (cell.isWater) {
      influenceMap.push({
        x: cell.x,
        y: cell.y,
        ownerCivilizationId: null,
        rivalCivilizationId: null,
        contested: false,
        warZone: false,
      });
      continue;
    }

    const scores = new Map<string, number>();

    for (const settlement of settlements) {
      const score =
        (settlement.population / 110) /
        (1 + distance(cell, settlement) * 0.88 + cell.elevation * 1.4);
      scores.set(settlement.civilizationId, (scores.get(settlement.civilizationId) ?? 0) + score);
    }

    const ranked = [...scores.entries()].sort((left, right) => right[1] - left[1]);
    const [top, second] = ranked;
    const ownerCivilizationId = top?.[0] ?? null;
    const rivalCivilizationId = second?.[0] ?? null;
    const contested =
      ownerCivilizationId !== null &&
      rivalCivilizationId !== null &&
      second[1] / top[1] > 0.84;
    const warZone =
      contested &&
      conflictPairs.has(conflictId(ownerCivilizationId ?? '', rivalCivilizationId ?? ''));

    influenceMap.push({
      x: cell.x,
      y: cell.y,
      ownerCivilizationId,
      rivalCivilizationId,
      contested,
      warZone,
    });
  }

  return influenceMap;
}

function frontierPressure(influenceMap: InfluenceCell[]) {
  const frontier = new Map<string, number>();

  for (const cell of influenceMap) {
    if (!cell.contested || !cell.ownerCivilizationId || !cell.rivalCivilizationId) {
      continue;
    }

    const id = conflictId(cell.ownerCivilizationId, cell.rivalCivilizationId);
    frontier.set(id, (frontier.get(id) ?? 0) + 1);
  }

  return frontier;
}

export function evolveConflicts(
  settlements: Settlement[],
  civilizations: Civilization[],
  influenceMap: InfluenceCell[],
  conflicts: Conflict[],
  year: number,
) {
  const frontier = frontierPressure(influenceMap);
  const active = conflicts.filter((conflict) => conflict.untilYear > year);
  const byId = new Map(active.map((conflict) => [conflict.id, conflict]));

  for (const [pairId, pressure] of frontier.entries()) {
    if (pressure < 10 || byId.has(pairId) || year % 10 !== 0) {
      continue;
    }

    const [first, second] = pairId.split('::');
    const firstPower = civilizationPower(first, settlements, civilizations);
    const secondPower = civilizationPower(second, settlements, civilizations);
    const firstAggression = findCivilization(civilizations, first)?.aggression ?? 0.5;
    const secondAggression = findCivilization(civilizations, second)?.aggression ?? 0.5;

    if ((firstAggression + secondAggression) / 2 < 0.42) {
      continue;
    }

    active.push({
      id: pairId,
      attackerCivilizationId: firstPower >= secondPower ? first : second,
      defenderCivilizationId: firstPower >= secondPower ? second : first,
      untilYear: year + 14,
    });
  }

  return active;
}

export function resolveConflicts(
  settlements: Settlement[],
  civilizations: Civilization[],
  conflicts: Conflict[],
  year: number,
) {
  if (year % 6 !== 0) {
    return {
      settlements,
      events: [] as TimelineEvent[],
    };
  }

  const nextSettlements = settlements.map((settlement) => ({ ...settlement }));
  const events: TimelineEvent[] = [];

  for (const conflict of conflicts) {
    const attackerPower = civilizationPower(conflict.attackerCivilizationId, nextSettlements, civilizations);
    const defenderPower = civilizationPower(conflict.defenderCivilizationId, nextSettlements, civilizations);

    const attackerSettlements = nextSettlements.filter(
      (settlement) => settlement.civilizationId === conflict.attackerCivilizationId,
    );
    const defenderSettlements = nextSettlements.filter(
      (settlement) => settlement.civilizationId === conflict.defenderCivilizationId,
    );

    if (attackerSettlements.length === 0 || defenderSettlements.length === 0) {
      continue;
    }

    const borderTarget = defenderSettlements
      .map((defender) => ({
        settlement: defender,
        distance: Math.min(...attackerSettlements.map((attacker) => distance(attacker, defender))),
      }))
      .sort((left, right) => left.distance - right.distance)[0];

    if (!borderTarget) {
      continue;
    }

    if (attackerPower > defenderPower * 0.96) {
      borderTarget.settlement.civilizationId = conflict.attackerCivilizationId;
      borderTarget.settlement.population = Math.max(40, Math.round(borderTarget.settlement.population * 0.72));
      events.push({
        id: `capture-${conflict.id}-${year}`,
        year,
        type: 'war',
        description: `${borderTarget.settlement.name} changes hands after a frontier campaign.`,
        severity: 'high',
      });
    } else {
      borderTarget.settlement.population = Math.max(35, Math.round(borderTarget.settlement.population * 0.9));
      events.push({
        id: `war-${conflict.id}-${year}`,
        year,
        type: 'war',
        description: `Border fighting flares between rival civilisations without a decisive capture.`,
        severity: 'medium',
      });
    }
  }

  return {
    settlements: nextSettlements,
    events,
  };
}
