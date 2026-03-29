import type {
  BiomeCell,
  Civilization,
  GeneratedWorld,
  InfluenceCell,
  OverlayMode,
  RoadEdge,
  Ruin,
  Settlement,
} from '../sim/types';

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function mixChannel(a: number, b: number, t: number) {
  return Math.round(lerp(a, b, t));
}

function interpolateColor(
  from: [number, number, number],
  to: [number, number, number],
  t: number,
) {
  return `rgb(${mixChannel(from[0], to[0], t)} ${mixChannel(from[1], to[1], t)} ${mixChannel(
    from[2],
    to[2],
    t,
  )})`;
}

function biomeColor(cell: BiomeCell) {
  switch (cell.biome) {
    case 'ocean':
      return 'rgb(25 76 122)';
    case 'shoals':
      return 'rgb(60 126 176)';
    case 'wetland':
      return 'rgb(72 125 94)';
    case 'plains':
      return 'rgb(168 176 105)';
    case 'forest':
      return 'rgb(57 103 72)';
    case 'steppe':
      return 'rgb(143 126 85)';
    case 'desert':
      return 'rgb(194 168 112)';
    case 'tundra':
      return 'rgb(151 164 170)';
    case 'alpine':
      return 'rgb(115 122 138)';
    default:
      return 'rgb(140 140 140)';
  }
}

function overlayColor(
  cell: BiomeCell,
  overlayMode: OverlayMode,
  influence: InfluenceCell | undefined,
  civilizationsById: Map<string, Civilization>,
) {
  switch (overlayMode) {
    case 'elevation':
      return interpolateColor([37, 74, 122], [229, 227, 214], clamp(cell.elevation));
    case 'temperature':
      return interpolateColor([72, 118, 176], [214, 129, 78], clamp(cell.temperature));
    case 'fertility':
      return interpolateColor([97, 72, 54], [145, 191, 105], clamp(cell.fertility));
    case 'resources':
      return interpolateColor([74, 85, 102], [216, 178, 94], clamp(cell.resourceRichness));
    case 'borders': {
      if (cell.isWater) {
        return biomeColor(cell);
      }

      if (influence?.warZone) {
        return 'rgba(204, 71, 71, 0.95)';
      }

      if (influence?.contested) {
        return 'rgba(223, 177, 82, 0.92)';
      }

      if (influence?.ownerCivilizationId) {
        return civilizationsById.get(influence.ownerCivilizationId)?.color ?? 'rgb(140 140 140)';
      }

      return biomeColor(cell);
    }
    case 'biome':
    default:
      return biomeColor(cell);
  }
}

function settlementRadius(settlement: Settlement) {
  if (settlement.tier === 'city') {
    return 5.6;
  }

  if (settlement.tier === 'town') {
    return 4.2;
  }

  return 3.2;
}

export function drawWorld(
  canvas: HTMLCanvasElement,
  world: GeneratedWorld,
  overlayMode: OverlayMode,
  civilizations: Civilization[],
  influenceMap: InfluenceCell[],
  roads: RoadEdge[],
  ruins: Ruin[],
  settlements: Settlement[],
) {
  const { width, height } = world.config;
  const pixelRatio = window.devicePixelRatio || 1;
  const displayWidth = Math.min(window.innerWidth * 0.66, 980);
  const aspectRatio = height / width;
  const displayHeight = displayWidth * aspectRatio;
  const civilizationsById = new Map(civilizations.map((civilization) => [civilization.id, civilization]));

  canvas.width = Math.floor(displayWidth * pixelRatio);
  canvas.height = Math.floor(displayHeight * pixelRatio);
  canvas.style.width = `${displayWidth}px`;
  canvas.style.height = `${displayHeight}px`;

  const context = canvas.getContext('2d');

  if (!context) {
    return;
  }

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, displayWidth, displayHeight);
  context.imageSmoothingEnabled = false;

  const cellWidth = displayWidth / width;
  const cellHeight = displayHeight / height;

  for (const cell of world.cells) {
    const influence = influenceMap[cell.y * width + cell.x];
    context.fillStyle = overlayColor(cell, overlayMode, influence, civilizationsById);
    context.fillRect(cell.x * cellWidth, cell.y * cellHeight, cellWidth + 0.7, cellHeight + 0.7);
  }

  context.globalAlpha = overlayMode === 'borders' ? 0.45 : 0.88;
  for (const cell of world.cells) {
    if (cell.riverStrength <= 0) {
      continue;
    }

    const riverBoost = clamp(cell.riverStrength / 3.5);
    context.fillStyle = interpolateColor([105, 170, 215], [210, 237, 255], riverBoost);
    context.fillRect(
      cell.x * cellWidth + cellWidth * 0.18,
      cell.y * cellHeight + cellHeight * 0.18,
      cellWidth * 0.64,
      cellHeight * 0.64,
    );
  }

  context.globalAlpha = 1;
  context.strokeStyle = 'rgba(253, 246, 227, 0.24)';
  context.lineWidth = 1;
  context.strokeRect(0.5, 0.5, displayWidth - 1, displayHeight - 1);

  for (const road of roads) {
    const visiblePoints = Math.max(2, Math.ceil(road.path.length * road.progress));
    const path = road.path.slice(0, visiblePoints);

    if (path.length < 2) {
      continue;
    }

    context.beginPath();
    context.moveTo((path[0].x + 0.5) * cellWidth, (path[0].y + 0.5) * cellHeight);

    for (let index = 1; index < path.length; index += 1) {
      context.lineTo((path[index].x + 0.5) * cellWidth, (path[index].y + 0.5) * cellHeight);
    }

    context.strokeStyle = `rgba(235, 202, 140, ${0.18 + road.strength * 0.65})`;
    context.lineWidth = 1.2 + road.tradeVolume / 55;
    context.stroke();
  }

  for (const ruin of ruins) {
    const centerX = (ruin.x + 0.5) * cellWidth;
    const centerY = (ruin.y + 0.5) * cellHeight;

    context.strokeStyle = 'rgba(205, 209, 214, 0.82)';
    context.lineWidth = 1.4;
    context.beginPath();
    context.moveTo(centerX - 3, centerY - 3);
    context.lineTo(centerX + 3, centerY + 3);
    context.moveTo(centerX + 3, centerY - 3);
    context.lineTo(centerX - 3, centerY + 3);
    context.stroke();
  }

  for (const settlement of settlements) {
    const centerX = (settlement.x + 0.5) * cellWidth;
    const centerY = (settlement.y + 0.5) * cellHeight;
    const radius = settlementRadius(settlement);
    const civilization = civilizationsById.get(settlement.civilizationId);

    context.beginPath();
    context.fillStyle = civilization?.color ?? 'rgb(217 231 237)';
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
    context.fill();

    context.strokeStyle = 'rgba(17, 22, 28, 0.88)';
    context.lineWidth = 1.5;
    context.stroke();
  }
}
