import { hash2D, mulberry32 } from './rng';
import type { BiomeCell, BiomeType, GeneratedWorld, WorldConfig } from './types';

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function smoothstep(value: number) {
  return value * value * (3 - 2 * value);
}

function noise(seed: number, x: number, y: number) {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const tx = x - cellX;
  const ty = y - cellY;

  const a = hash2D(seed, cellX, cellY);
  const b = hash2D(seed, cellX + 1, cellY);
  const c = hash2D(seed, cellX, cellY + 1);
  const d = hash2D(seed, cellX + 1, cellY + 1);

  const sx = smoothstep(tx);
  const sy = smoothstep(ty);

  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

function fractalNoise(
  seed: number,
  x: number,
  y: number,
  octaves: number,
  persistence: number,
  lacunarity: number,
) {
  let amplitude = 1;
  let frequency = 1;
  let total = 0;
  let maxAmplitude = 0;

  for (let index = 0; index < octaves; index += 1) {
    total += noise(seed + index * 127, x * frequency, y * frequency) * amplitude;
    maxAmplitude += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }

  return total / maxAmplitude;
}

function dominantBiomeLabel(counts: Map<BiomeType, number>) {
  let winner: BiomeType = 'plains';
  let largest = -1;

  for (const [biome, count] of counts.entries()) {
    if (count > largest && biome !== 'ocean') {
      winner = biome;
      largest = count;
    }
  }

  return winner.charAt(0).toUpperCase() + winner.slice(1);
}

function classifyBiome(cell: Pick<BiomeCell, 'elevation' | 'temperature' | 'fertility' | 'isWater'>) {
  if (cell.isWater) {
    return cell.elevation < 0.36 ? 'ocean' : 'shoals';
  }

  if (cell.elevation > 0.82) {
    return 'alpine';
  }

  if (cell.temperature < 0.22) {
    return 'tundra';
  }

  if (cell.fertility > 0.76) {
    return 'wetland';
  }

  if (cell.fertility > 0.58) {
    return cell.temperature > 0.5 ? 'forest' : 'plains';
  }

  if (cell.fertility < 0.2 && cell.temperature > 0.55) {
    return 'desert';
  }

  return 'steppe';
}

function createSignature(cells: BiomeCell[], seed: number) {
  let hash = seed >>> 0;

  for (let index = 0; index < cells.length; index += 37) {
    const cell = cells[index];
    hash = Math.imul(hash ^ Math.round(cell.elevation * 1000), 16777619) >>> 0;
    hash = Math.imul(hash ^ Math.round(cell.temperature * 1000), 16777619) >>> 0;
    hash = Math.imul(hash ^ Math.round(cell.fertility * 1000), 16777619) >>> 0;
    hash = Math.imul(hash ^ Math.round(cell.riverStrength * 1000), 16777619) >>> 0;
  }

  return `seed-${seed}-${hash.toString(16).padStart(8, '0')}`;
}

function getIndex(x: number, y: number, width: number) {
  return y * width + x;
}

function neighbors(x: number, y: number, width: number, height: number) {
  const result: Array<{ x: number; y: number }> = [];

  for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      if (offsetX === 0 && offsetY === 0) {
        continue;
      }

      const nextX = x + offsetX;
      const nextY = y + offsetY;

      if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) {
        continue;
      }

      result.push({ x: nextX, y: nextY });
    }
  }

  return result;
}

function nearbyWaterInfluence(cells: BiomeCell[], cell: BiomeCell, width: number, height: number) {
  let score = 0;
  let weight = 0;

  for (let offsetY = -3; offsetY <= 3; offsetY += 1) {
    for (let offsetX = -3; offsetX <= 3; offsetX += 1) {
      const nextX = cell.x + offsetX;
      const nextY = cell.y + offsetY;

      if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) {
        continue;
      }

      const distance = Math.abs(offsetX) + Math.abs(offsetY);
      const localWeight = distance === 0 ? 1 : 1 / distance;
      const neighbor = cells[getIndex(nextX, nextY, width)];
      weight += localWeight;

      if (neighbor.isWater || neighbor.riverStrength > 0) {
        score += localWeight;
      }
    }
  }

  return weight === 0 ? 0 : score / weight;
}

function carveRivers(cells: BiomeCell[], config: WorldConfig) {
  const { width, height, seaLevel, riverDensity } = config;
  const random = mulberry32(config.seed);
  const sources = [...cells]
    .filter((cell) => !cell.isWater && cell.elevation > seaLevel + 0.18)
    .sort((left, right) => right.elevation - left.elevation);

  const riverCount = Math.max(6, Math.floor((width * height) / 520) + Math.round(riverDensity * 8));
  const riverStep = Math.max(1, Math.floor(sources.length / riverCount));

  for (let riverIndex = 0; riverIndex < riverCount; riverIndex += 1) {
    const source = sources[riverIndex * riverStep];

    if (!source) {
      continue;
    }

    let current = source;
    const visited = new Set<number>();
    const strength = 1.1 + random() * 2.2;

    for (let step = 0; step < width + height; step += 1) {
      const currentIndex = getIndex(current.x, current.y, width);

      if (visited.has(currentIndex)) {
        break;
      }

      visited.add(currentIndex);
      current.riverStrength += strength * (1 - step / (width + height));

      if (current.isWater) {
        break;
      }

      const options = neighbors(current.x, current.y, width, height)
        .map(({ x, y }) => cells[getIndex(x, y, width)])
        .sort((left, right) => {
          const leftScore = left.elevation - left.riverStrength * 0.01;
          const rightScore = right.elevation - right.riverStrength * 0.01;
          return leftScore - rightScore;
        });

      const next = options.find(
        (option) => option.elevation < current.elevation || option.isWater || option.riverStrength > 0,
      );

      if (!next) {
        break;
      }

      if (next.elevation > current.elevation + 0.015 && !next.isWater) {
        break;
      }

      current = next;
    }
  }
}

export function generateWorld(config: WorldConfig): GeneratedWorld {
  const { width, height, seaLevel, climateHarshness, fertility, resourceAbundance } = config;
  const cells: BiomeCell[] = [];
  const biomeCounts = new Map<BiomeType, number>();

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const nx = x / Math.max(1, width - 1) - 0.5;
      const ny = y / Math.max(1, height - 1) - 0.5;
      const distance = Math.sqrt(nx * nx * 1.24 + ny * ny * 0.86);
      const continent = clamp(1 - distance * 1.85);

      const macro = fractalNoise(config.seed + 11, x / 26, y / 26, 5, 0.55, 2.05);
      const regional = fractalNoise(config.seed + 73, x / 12, y / 12, 4, 0.53, 2.2);
      const detail = fractalNoise(config.seed + 131, x / 5.5, y / 5.5, 3, 0.45, 2.4);
      const uplift = clamp((macro * 0.55 + regional * 0.35 + detail * 0.1) * 1.2);
      const elevation = clamp(continent * 0.84 + uplift * 0.42 - (1 - continent) * 0.3);

      const latitude = 1 - Math.abs((y / Math.max(1, height - 1)) * 2 - 1);
      const climateNoise = fractalNoise(config.seed + 211, x / 18, y / 18, 4, 0.52, 2.1);
      const climateBlend = lerp(latitude, climateNoise, 0.22 + climateHarshness * 0.18);
      const temperature = clamp(
        climateBlend - elevation * (0.24 + climateHarshness * 0.24) + (0.5 - climateHarshness) * 0.08,
      );

      const moistureNoise = fractalNoise(config.seed + 307, x / 15, y / 15, 4, 0.5, 2.1);
      const moisture = clamp(moistureNoise * (1.08 - climateHarshness * 0.28));
      const resourceNoise = fractalNoise(config.seed + 401, x / 9.5, y / 9.5, 4, 0.58, 2.15);

      cells.push({
        x,
        y,
        elevation,
        temperature,
        moisture,
        fertility: 0,
        resourceRichness: clamp(
          (resourceNoise * 0.62 + elevation * 0.28 + (1 - temperature) * 0.1) * resourceAbundance,
        ),
        riverStrength: 0,
        isWater: elevation <= seaLevel,
        biome: 'plains',
      });
    }
  }

  carveRivers(cells, config);

  let waterTiles = 0;
  let riverTiles = 0;
  let totalElevation = 0;
  let totalFertility = 0;
  let highestPeak = 0;

  for (const cell of cells) {
    const waterInfluence = nearbyWaterInfluence(cells, cell, width, height);
    const riverInfluence = clamp(cell.riverStrength / 2.5);
    const altitudePenalty = clamp((cell.elevation - seaLevel) * 1.25);

    cell.fertility = cell.isWater
      ? 0
      : clamp(
          (cell.moisture * 0.48 + waterInfluence * 0.34 + riverInfluence * 0.18) * fertility -
            altitudePenalty * 0.26,
        );
    cell.biome = classifyBiome(cell);

    biomeCounts.set(cell.biome, (biomeCounts.get(cell.biome) ?? 0) + 1);
    totalElevation += cell.elevation;
    totalFertility += cell.fertility;
    highestPeak = Math.max(highestPeak, cell.elevation);

    if (cell.isWater) {
      waterTiles += 1;
    }

    if (cell.riverStrength > 0.25) {
      riverTiles += 1;
    }
  }

  return {
    config,
    cells,
    summary: {
      waterCoverage: waterTiles / cells.length,
      averageElevation: totalElevation / cells.length,
      averageFertility: totalFertility / cells.length,
      riverTiles,
      highestPeak,
      signature: createSignature(cells, config.seed),
      dominantBiomeLabel: dominantBiomeLabel(biomeCounts),
    },
  };
}
