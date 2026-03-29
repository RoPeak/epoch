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
  { label: 'Biomes', value: 'biome' },
  { label: 'Borders', value: 'borders' },
  { label: 'Elevation', value: 'elevation' },
  { label: 'Temperature', value: 'temperature' },
  { label: 'Fertility', value: 'fertility' },
  { label: 'Resources', value: 'resources' },
];

export function App() {
  const [draftConfig, setDraftConfig] = useState<WorldConfig>(DEFAULT_WORLD_CONFIG);
  const [activeConfig, setActiveConfig] = useState<WorldConfig>(DEFAULT_WORLD_CONFIG);
  const [simulationConfig, setSimulationConfig] = useState<SimulationConfig>(DEFAULT_SIMULATION_CONFIG);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('borders');
  const [world, setWorld] = useState(() => generateWorld(DEFAULT_WORLD_CONFIG));
  const [simulation, setSimulation] = useState<SimulationState>(() =>
    createSimulation(generateWorld(DEFAULT_WORLD_CONFIG), DEFAULT_SIMULATION_CONFIG),
  );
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

    setSimulationConfig(normalizedSimulation);
    setSimulation(createSimulation(nextWorld, normalizedSimulation));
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

  function advanceYear() {
    setSimulation((current) => stepSimulation(current, simulationConfig));
  }

  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setSimulation((current) => {
        const next = stepSimulation(current, simulationConfig);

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
  const roadCount = simulation.roads.filter((road) => road.progress >= 1).length;
  const recentEvents = [...simulation.events].slice(-6).reverse();

  return (
    <main className="shell">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Stage 5 - Decline and Collapse</p>
          <h1>{appCopy.title}</h1>
          <p className="lede">{appCopy.tagline}</p>
          <p className="body">{appCopy.description}</p>
        </div>

        <div className="hero-card">
          <p className="hero-card-label">Deterministic Replay</p>
          <p className="hero-card-seed">{world.summary.signature}</p>
          <p className="hero-card-text">
            The same seed and config always generate the same borders, wars, ruins, collapses, and
            recolonisation patterns.
          </p>
          <div className="hero-actions">
            <button type="button" className="button button-primary" onClick={generate}>
              Generate World
            </button>
            <button type="button" className="button" onClick={replaySeed}>
              Replay Seed
            </button>
          </div>
        </div>
      </section>

      <section className="workspace">
        <aside className="control-panel">
          <div className="panel-section">
            <div className="section-heading">
              <h2>Scenario Presets</h2>
              <p>Quick starting points for different world shapes.</p>
            </div>

            <div className="preset-grid">
              {SCENARIO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="preset-card"
                  onClick={() => applyPreset(preset)}
                >
                  <span>{preset.name}</span>
                  <small>{preset.description}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="panel-section">
            <div className="section-heading">
              <h2>World Controls</h2>
              <p>Stage 5 adds collapse pressure, ruins, and recolonisation on top of borders and war.</p>
            </div>

            <label className="control">
              <span>Seed</span>
              <input
                type="number"
                value={draftConfig.seed}
                onChange={(event) => updateConfig('seed', Number(event.target.value) || 0)}
              />
            </label>

            <label className="control">
              <span>Map Width: {draftConfig.width}</span>
              <input
                type="range"
                min="56"
                max="140"
                step="4"
                value={draftConfig.width}
                onChange={(event) => updateConfig('width', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Map Height: {draftConfig.height}</span>
              <input
                type="range"
                min="40"
                max="96"
                step="4"
                value={draftConfig.height}
                onChange={(event) => updateConfig('height', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Sea Level: {draftConfig.seaLevel.toFixed(2)}</span>
              <input
                type="range"
                min="0.28"
                max="0.62"
                step="0.01"
                value={draftConfig.seaLevel}
                onChange={(event) => updateConfig('seaLevel', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Climate Harshness: {draftConfig.climateHarshness.toFixed(2)}</span>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.01"
                value={draftConfig.climateHarshness}
                onChange={(event) => updateConfig('climateHarshness', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Fertility Bias: {draftConfig.fertility.toFixed(2)}</span>
              <input
                type="range"
                min="0.45"
                max="1.25"
                step="0.01"
                value={draftConfig.fertility}
                onChange={(event) => updateConfig('fertility', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Resource Abundance: {draftConfig.resourceAbundance.toFixed(2)}</span>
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

            <label className="control">
              <span>River Density: {draftConfig.riverDensity.toFixed(2)}</span>
              <input
                type="range"
                min="0.35"
                max="1.4"
                step="0.01"
                value={draftConfig.riverDensity}
                onChange={(event) => updateConfig('riverDensity', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Founding Settlements: {simulationConfig.initialSettlementCount}</span>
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

            <label className="control">
              <span>Growth Horizon: {simulationConfig.maxYears} years</span>
              <input
                type="range"
                min="80"
                max="260"
                step="10"
                value={simulationConfig.maxYears}
                onChange={(event) => updateSimulationConfig('maxYears', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Trade Affinity: {simulationConfig.tradeAffinity.toFixed(2)}</span>
              <input
                type="range"
                min="0.35"
                max="1.2"
                step="0.01"
                value={simulationConfig.tradeAffinity}
                onChange={(event) => updateSimulationConfig('tradeAffinity', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Road Build Rate: {simulationConfig.roadBuildRate.toFixed(2)}</span>
              <input
                type="range"
                min="0.08"
                max="0.32"
                step="0.01"
                value={simulationConfig.roadBuildRate}
                onChange={(event) => updateSimulationConfig('roadBuildRate', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Aggression: {simulationConfig.aggression.toFixed(2)}</span>
              <input
                type="range"
                min="0.2"
                max="1"
                step="0.01"
                value={simulationConfig.aggression}
                onChange={(event) => updateSimulationConfig('aggression', Number(event.target.value))}
              />
            </label>

            <label className="control">
              <span>Collapse Pressure: {simulationConfig.collapsePressure.toFixed(2)}</span>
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

            <div className="action-row">
              <button type="button" className="button button-primary" onClick={generate}>
                Generate
              </button>
              <button type="button" className="button" onClick={randomizeSeed}>
                Randomize
              </button>
            </div>
          </div>

          <div className="panel-section">
            <div className="section-heading">
              <h2>Overlay</h2>
              <p>Switch between terrain layers and the political border view.</p>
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
          </div>
        </aside>

        <section className="viewport">
          <div className="simulation-bar">
            <div>
              <p className="map-label">Civilisation Timeline</p>
              <h2>Year {simulation.year}</h2>
            </div>
            <div className="hero-actions">
              <button
                type="button"
                className="button button-primary"
                onClick={() => setIsPlaying((current) => !current)}
              >
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button type="button" className="button" onClick={advanceYear}>
                Advance Year
              </button>
            </div>
          </div>

          <div className="map-frame">
            <div className="map-frame-header">
              <div>
                <p className="map-label">Generated World</p>
                <h2>{world.summary.dominantBiomeLabel}</h2>
              </div>

              <div className="map-meta">
                <span>
                  {activeConfig.width} x {activeConfig.height}
                </span>
                <span>Overlay: {overlayMode}</span>
                <span>{snapshot.civilizationCount} civilisations</span>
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

          <div className="metric-grid">
            <article className="metric-card">
              <span>Total Population</span>
              <strong>{snapshot.population}</strong>
            </article>
            <article className="metric-card">
              <span>Civilisations</span>
              <strong>{snapshot.civilizationCount}</strong>
            </article>
            <article className="metric-card">
              <span>Active Wars</span>
              <strong>{snapshot.activeWars}</strong>
            </article>
            <article className="metric-card">
              <span>Ruins</span>
              <strong>{snapshot.ruinCount}</strong>
            </article>
            <article className="metric-card">
              <span>Contested Tiles</span>
              <strong>
                {snapshot.contestedTiles}
              </strong>
            </article>
            <article className="metric-card">
              <span>Road Links / Cities</span>
              <strong>
                {roadCount} / {cityCount}
              </strong>
            </article>
          </div>

          <div className="event-panel">
            <div className="section-heading">
              <h2>Recent Events</h2>
              <p>Border tension, collapse, recolonisation, and war-driven captures in the current run.</p>
            </div>
            <div className="event-list">
              {recentEvents.map((event) => (
                <article key={event.id} className="event-item">
                  <span className="event-year">Year {event.year}</span>
                  <strong>{event.type}</strong>
                  <p>{event.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </section>
    </main>
  );
}
