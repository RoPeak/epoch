import type { BiomeCell, GeneratedWorld, RoadEdge, Settlement, SimulationConfig } from './types';

type Point = { x: number; y: number };

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function distance(a: Point, b: Point) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function keyFor(x: number, y: number) {
  return `${x},${y}`;
}

function cellAt(world: GeneratedWorld, x: number, y: number) {
  return world.cells[y * world.config.width + x];
}

function neighbors(world: GeneratedWorld, x: number, y: number) {
  const points: Point[] = [];

  for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      if (offsetX === 0 && offsetY === 0) {
        continue;
      }

      const nextX = x + offsetX;
      const nextY = y + offsetY;

      if (nextX < 0 || nextY < 0 || nextX >= world.config.width || nextY >= world.config.height) {
        continue;
      }

      points.push({ x: nextX, y: nextY });
    }
  }

  return points;
}

function movementCost(cell: BiomeCell) {
  if (cell.isWater) {
    return 999;
  }

  return 1 + cell.elevation * 2.6 + (1 - cell.fertility) * 0.7 - clamp(cell.riverStrength / 5) * 0.25;
}

function reconstructPath(cameFrom: Map<string, Point>, current: Point) {
  const path = [current];
  let cursor = current;

  while (cameFrom.has(keyFor(cursor.x, cursor.y))) {
    cursor = cameFrom.get(keyFor(cursor.x, cursor.y))!;
    path.unshift(cursor);
  }

  return path;
}

export function routeBetween(world: GeneratedWorld, start: Point, end: Point) {
  const open = [start];
  const openSet = new Set([keyFor(start.x, start.y)]);
  const cameFrom = new Map<string, Point>();
  const gScore = new Map<string, number>([[keyFor(start.x, start.y), 0]]);
  const fScore = new Map<string, number>([[keyFor(start.x, start.y), distance(start, end)]]);

  while (open.length > 0) {
    open.sort((left, right) => (fScore.get(keyFor(left.x, left.y)) ?? Infinity) - (fScore.get(keyFor(right.x, right.y)) ?? Infinity));
    const current = open.shift()!;
    openSet.delete(keyFor(current.x, current.y));

    if (current.x === end.x && current.y === end.y) {
      return reconstructPath(cameFrom, current);
    }

    for (const next of neighbors(world, current.x, current.y)) {
      const nextCell = cellAt(world, next.x, next.y);
      if (nextCell.isWater && (next.x !== end.x || next.y !== end.y)) {
        continue;
      }

      const tentative = (gScore.get(keyFor(current.x, current.y)) ?? Infinity) + movementCost(nextCell);
      const nextKey = keyFor(next.x, next.y);

      if (tentative >= (gScore.get(nextKey) ?? Infinity)) {
        continue;
      }

      cameFrom.set(nextKey, current);
      gScore.set(nextKey, tentative);
      fScore.set(nextKey, tentative + distance(next, end));

      if (!openSet.has(nextKey)) {
        open.push(next);
        openSet.add(nextKey);
      }
    }
  }

  return [start, end];
}

function roadId(a: string, b: string) {
  return [a, b].sort().join('::');
}

function candidatePairs(settlements: Settlement[]) {
  const pairs: Array<{ from: Settlement; to: Settlement }> = [];

  for (const settlement of settlements) {
    const nearest = [...settlements]
      .filter((other) => other.id !== settlement.id)
      .sort((left, right) => distance(settlement, left) - distance(settlement, right))
      .slice(0, 2);

    for (const other of nearest) {
      if (settlement.id < other.id) {
        pairs.push({ from: settlement, to: other });
      }
    }
  }

  return pairs;
}

export function buildRoads(
  world: GeneratedWorld,
  settlements: Settlement[],
  previousRoads: RoadEdge[],
  config: SimulationConfig,
) {
  const previousById = new Map(previousRoads.map((road) => [road.id, road]));

  return candidatePairs(settlements).map(({ from, to }) => {
    const id = roadId(from.id, to.id);
    const existing = previousById.get(id);
    const path = existing?.path ?? routeBetween(world, from, to);
    const routeLength = Math.max(path.length, 1);
    const progress = clamp((existing?.progress ?? 0) + config.roadBuildRate);
    const strength = clamp((from.population + to.population) / (routeLength * 16));
    const tradeVolume = Math.round(
      progress * config.tradeAffinity * Math.sqrt(from.population * to.population) / Math.max(routeLength / 3, 1),
    );

    return {
      id,
      fromSettlementId: from.id,
      toSettlementId: to.id,
      strength,
      tradeVolume,
      progress,
      path,
    };
  });
}
