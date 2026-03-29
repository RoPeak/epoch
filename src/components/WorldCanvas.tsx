import { useEffect, useRef } from 'react';
import { drawWorld } from '../render/worldRenderer';
import type {
  Civilization,
  GeneratedWorld,
  InfluenceCell,
  OverlayMode,
  RoadEdge,
  Ruin,
  Settlement,
} from '../sim/types';

type WorldCanvasProps = {
  civilizations: Civilization[];
  influenceMap: InfluenceCell[];
  overlayMode: OverlayMode;
  roads: RoadEdge[];
  ruins: Ruin[];
  settlements: Settlement[];
  world: GeneratedWorld;
};

export function WorldCanvas({
  civilizations,
  influenceMap,
  overlayMode,
  roads,
  ruins,
  settlements,
  world,
}: WorldCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    drawWorld(canvas, world, overlayMode, civilizations, influenceMap, roads, ruins, settlements);
  }, [civilizations, influenceMap, overlayMode, roads, ruins, settlements, world]);

  return <canvas ref={canvasRef} className="world-canvas" aria-label="generated world map" />;
}
