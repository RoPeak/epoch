import { useEffect, useState } from 'react';
import { WorldCanvas } from './components/WorldCanvas';
import { appCopy } from './config/appCopy';
import {
  DEFAULT_SIMULATION_CONFIG,
  DEFAULT_WORLD_CONFIG,
  SCENARIO_PRESETS,
  normalizeWorldConfig,
} from './sim/config';
import { createSimulation, snapshotSimulation, stepSimulation } from './sim/simulation';
import { generateWorld } from './sim/world';
import type { OverlayMode, ScenarioPreset, SimulationConfig, SimulationState, WorldConfig } from './sim/types';

const OVERLAY_OPTIONS: Array<{ label: string; value: OverlayMode }> = [
  { label: 'Borders', value: 'borders' },
  { label: 'Biomes', value: 'biome' },
  { label: 'Elevation', value: 'elevation' },
  { label: 'Temperature', value: 'temperature' },
  { label: 'Fertility', value: 'fertility' },
  { label: 'Resources', value: 'resources' },
];

function createInitialSimulation() {
  const world = generateWorld(DEFAULT_WORLD_CONFIG);
  const simulation = createSimulation(world, DEFAULT_SIMULATION_CONFIG);
  return { world, simulation };
}

export function App() {
  const initial = createInitialSimulation();
  const [draftConfig, setDraftConfig] = useState<WorldConfig>(DEFAULT_WORLD_CONFIG);
  const [activeConfig, setActiveConfig] = useState<WorldConfig>(DEFAULT_WORLD_CONFIG);
  const [simulationConfig, setSimulationConfig] = useState<SimulationConfig>(DEFAULT_SIMULATION_CONFIG);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('borders');
  const [world, setWorld] = useState(initial.world);
  const [simulation, setSimulation] = useState<SimulationState>(initial.simulation);
  const [history, setHistory] = useState<SimulationState[]>([initial.simulation]);
  const [isPlaying, setIsPlaying] = useState(false);

  function updateConfig<K extends keyof WorldConfig>(key: K, value: WorldConfig[K]) {
    setDraftConfig((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function updateSimulationConfig<K extends keyof SimulationConfig>(
    key: K,
    value: SimulationConfig[K],
  ) {
    setSimulationConfig((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function resetSimulation(
    nextWorld: typeof world,
    nextWorldConfig: WorldConfig,
    nextSimulation = simulationConfig,
  ) {
    const normalizedSimulation = {
      ...nextSimulation,
      world: nextWorldConfig,
    };
    const nextState = createSimulation(nextWorld, normalizedSimulation);

    setSimulationConfig(normalizedSimulation);
    setSimulation(nextState);
    setHistory([nextState]);
    setIsPlaying(false);
  }

  function applyPreset(preset: ScenarioPreset) {
    const nextConfig = normalizeWorldConfig({
      ...DEFAULT_WORLD_CONFIG,
      ...preset.config,
    });

    setDraftConfig(nextConfig);
    setActiveConfig(nextConfig);
    const nextWorld = generateWorld(nextConfig);
    setWorld(nextWorld);
    resetSimulation(nextWorld, nextConfig);
  }

  function generate() {
    const nextConfig = normalizeWorldConfig(draftConfig);
    setDraftConfig(nextConfig);
    setActiveConfig(nextConfig);
    const nextWorld = generateWorld(nextConfig);
    setWorld(nextWorld);
    resetSimulation(nextWorld, nextConfig);
  }

  function randomizeSeed() {
    const nextConfig = normalizeWorldConfig({
      ...draftConfig,
      seed: Math.floor(Math.random() * 1_000_000_000),
    });

    setDraftConfig(nextConfig);
    setActiveConfig(nextConfig);
    const nextWorld = generateWorld(nextConfig);
    setWorld(nextWorld);
    resetSimulation(nextWorld, nextConfig);
  }

  function replaySeed() {
    const nextWorld = generateWorld(activeConfig);
    setWorld(nextWorld);
    resetSimulation(nextWorld, activeConfig);
  }

  function applyNextSimulation(current: SimulationState) {
    const next = stepSimulation(current, simulationConfig);

    setHistory((existing) => {
      if (existing[existing.length - 1]?.year === next.year) {
        return existing;
      }

      return [...existing, next];
    });

    return next;
  }

  function advanceYear() {
    setSimulation((current) => applyNextSimulation(current));
  }

  function scrubHistory(index: number) {
    const next = history[index];
    if (!next) {
      return;
    }

    setIsPlaying(false);
    setSimulation(next);
  }

  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setSimulation((current) => {
        const next = applyNextSimulation(current);

        if (next.year >= next.maxYear) {
          window.clearInterval(intervalId);
          setIsPlaying(false);
        }

        return next;
      });
    }, 220 / simulationConfig.simulationSpeed);

    return () => window.clearInterval(intervalId);
  }, [isPlaying, simulationConfig]);

  const snapshot = snapshotSimulation(simulation);
  const cityCount = simulation.settlements.filter((settlement) => settlement.tier === 'city').length;
  const recentEvents = [...simulation.events].slice(-5).reverse();
  const historyIndex = history.findIndex((entry) => entry.year === simulation.year);
  const metrics = [
    { label: 'Population', value: String(snapshot.population) },
    { label: 'Civilisations', value: String(snapshot.civilizationCount) },
    { label: 'Wars', value: String(snapshot.activeWars) },
    { label: 'Ruins', value: String(snapshot.ruinCount) },
    { label: 'Trade', value: String(snapshot.tradeVolume) },
    { label: 'Cities', value: String(cityCount) },
  ];

  return (
    <main className="shell">
      <section className="hero-simple">
        <div>
          <p className="eyebrow">Stage 6 - Observer UI and Replay</p>
          <h1>{appCopy.title}</h1>
        </div>
        <p className="lede">{appCopy.tagline}</p>
        <p className="body">{appCopy.description}</p>
      </section>

      <section className="preset-strip" aria-label="scenario presets">
        {SCENARIO_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="preset-pill"
            onClick={() => applyPreset(preset)}
          >
            <span>{preset.name}</span>
            <small>{preset.description}</small>
          </button>
        ))}
      </section>

      <section className="workspace workspace-simplified">
        <section className="viewport viewport-primary">
          <div className="stage-bar">
            <div className="stage-main">
              <p className="map-label">World Signature</p>
              <strong>{world.summary.signature}</strong>
            </div>
            <div className="stage-main">
              <p className="map-label">Year</p>
              <strong>{simulation.year}</strong>
            </div>
            <div className="toolbar">
              <button
                type="button"
                className="button button-primary"
                onClick={() => setIsPlaying((current) => !current)}
              >
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button type="button" className="button" onClick={advanceYear}>
                Step
              </button>
              <button type="button" className="button" onClick={generate}>
                Regenerate
              </button>
              <button type="button" className="button" onClick={randomizeSeed}>
                Randomize
              </button>
            </div>
          </div>

          <div className="map-frame map-frame-dominant">
            <div className="map-frame-header">
              <div>
                <p className="map-label">Observer View</p>
                <h2>{world.summary.dominantBiomeLabel}</h2>
              </div>

              <div className="map-meta">
                <span>
                  {activeConfig.width} x {activeConfig.height}
                </span>
                <span>Overlay: {overlayMode}</span>
              </div>
            </div>

            <WorldCanvas
              civilizations={simulation.civilizations}
              influenceMap={simulation.influenceMap}
              world={world}
              overlayMode={overlayMode}
              roads={simulation.roads}
              ruins={simulation.ruins}
              settlements={simulation.settlements}
            />
          </div>

          <div className="timeline-panel">
            <div className="timeline-header">
              <div>
                <p className="map-label">Replay Timeline</p>
                <strong>Scrub through the current run</strong>
              </div>
              <button type="button" className="button" onClick={replaySeed}>
                Reset Run
              </button>
            </div>

            <input
              className="timeline-slider"
              type="range"
              min="0"
              max={Math.max(0, history.length - 1)}
              step="1"
              value={Math.max(0, historyIndex)}
              onChange={(event) => scrubHistory(Number(event.target.value))}
            />

            <div className="metric-strip" aria-label="simulation metrics">
              {metrics.map((metric) => (
                <div key={metric.label} className="metric-inline">
                  <span>{metric.label}</span>
                  <strong>{metric.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <aside className="control-rail">
          <section className="rail-section">
            <div className="section-heading compact">
              <h2>Overlay</h2>
            </div>
            <div className="toggle-row" role="tablist" aria-label="map overlays">
              {OVERLAY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={option.value === overlayMode ? 'chip chip-active' : 'chip'}
                  onClick={() => setOverlayMode(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          <section className="rail-section">
            <div className="section-heading compact">
              <h2>Core Inputs</h2>
            </div>

            <label className="control compact-control">
              <span>Seed</span>
              <input
                type="number"
                value={draftConfig.seed}
                onChange={(event) => updateConfig('seed', Number(event.target.value) || 0)}
              />
            </label>

            <div className="dual-grid">
              <label className="control compact-control">
                <span>Width {draftConfig.width}</span>
                <input
                  type="range"
                  min="56"
                  max="140"
                  step="4"
                  value={draftConfig.width}
                  onChange={(event) => updateConfig('width', Number(event.target.value))}
                />
              </label>

              <label className="control compact-control">
                <span>Height {draftConfig.height}</span>
                <input
                  type="range"
                  min="40"
                  max="96"
                  step="4"
                  value={draftConfig.height}
                  onChange={(event) => updateConfig('height', Number(event.target.value))}
                />
              </label>
            </div>

            <label className="control compact-control">
              <span>Sea Level {draftConfig.seaLevel.toFixed(2)}</span>
              <input
                type="range"
                min="0.28"
                max="0.62"
                step="0.01"
                value={draftConfig.seaLevel}
                onChange={(event) => updateConfig('seaLevel', Number(event.target.value))}
              />
            </label>

            <label className="control compact-control">
              <span>Collapse {simulationConfig.collapsePressure.toFixed(2)}</span>
              <input
                type="range"
                min="0.2"
                max="1"
                step="0.01"
                value={simulationConfig.collapsePressure}
                onChange={(event) =>
                  updateSimulationConfig('collapsePressure', Number(event.target.value))
                }
              />
            </label>
          </section>

          <details className="rail-section rail-details">
            <summary>Advanced Controls</summary>

            <label className="control compact-control">
              <span>Climate {draftConfig.climateHarshness.toFixed(2)}</span>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.01"
                value={draftConfig.climateHarshness}
                onChange={(event) => updateConfig('climateHarshness', Number(event.target.value))}
              />
            </label>

            <label className="control compact-control">
              <span>Fertility {draftConfig.fertility.toFixed(2)}</span>
              <input
                type="range"
                min="0.45"
                max="1.25"
                step="0.01"
                value={draftConfig.fertility}
                onChange={(event) => updateConfig('fertility', Number(event.target.value))}
              />
            </label>

            <label className="control compact-control">
              <span>Resources {draftConfig.resourceAbundance.toFixed(2)}</span>
              <input
                type="range"
                min="0.5"
                max="1.3"
                step="0.01"
                value={draftConfig.resourceAbundance}
                onChange={(event) =>
                  updateConfig('resourceAbundance', Number(event.target.value))
                }
              />
            </label>

            <label className="control compact-control">
              <span>Rivers {draftConfig.riverDensity.toFixed(2)}</span>
              <input
                type="range"
                min="0.35"
                max="1.4"
                step="0.01"
                value={draftConfig.riverDensity}
                onChange={(event) => updateConfig('riverDensity', Number(event.target.value))}
              />
            </label>

            <label className="control compact-control">
              <span>Founders {simulationConfig.initialSettlementCount}</span>
              <input
                type="range"
                min="3"
                max="8"
                step="1"
                value={simulationConfig.initialSettlementCount}
                onChange={(event) =>
                  updateSimulationConfig('initialSettlementCount', Number(event.target.value))
                }
              />
            </label>

            <label className="control compact-control">
              <span>Horizon {simulationConfig.maxYears}</span>
              <input
                type="range"
                min="80"
                max="260"
                step="10"
                value={simulationConfig.maxYears}
                onChange={(event) => updateSimulationConfig('maxYears', Number(event.target.value))}
              />
            </label>

            <label className="control compact-control">
              <span>Trade {simulationConfig.tradeAffinity.toFixed(2)}</span>
              <input
                type="range"
                min="0.35"
                max="1.2"
                step="0.01"
                value={simulationConfig.tradeAffinity}
                onChange={(event) => updateSimulationConfig('tradeAffinity', Number(event.target.value))}
              />
            </label>

            <label className="control compact-control">
              <span>Roads {simulationConfig.roadBuildRate.toFixed(2)}</span>
              <input
                type="range"
                min="0.08"
                max="0.32"
                step="0.01"
                value={simulationConfig.roadBuildRate}
                onChange={(event) => updateSimulationConfig('roadBuildRate', Number(event.target.value))}
              />
            </label>

            <label className="control compact-control">
              <span>Aggression {simulationConfig.aggression.toFixed(2)}</span>
              <input
                type="range"
                min="0.2"
                max="1"
                step="0.01"
                value={simulationConfig.aggression}
                onChange={(event) => updateSimulationConfig('aggression', Number(event.target.value))}
              />
            </label>
          </details>

          <section className="rail-section rail-events">
            <div className="section-heading compact">
              <h2>Recent Events</h2>
            </div>
            <div className="event-stack">
              {recentEvents.map((event) => (
                <article key={event.id} className="event-line">
                  <span className="event-year">Year {event.year}</span>
                  <p>{event.description}</p>
                </article>
              ))}
            </div>
          </section>
        </aside>
      </section>
    </main>
  );
}
