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

const PLAYBACK_SPEEDS = [1, 2, 4] as const;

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
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SCENARIO_PRESETS[0].id);
  const [world, setWorld] = useState(initial.world);
  const [simulation, setSimulation] = useState<SimulationState>(initial.simulation);
  const [history, setHistory] = useState<SimulationState[]>([initial.simulation]);
  const [timelineIndex, setTimelineIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isEventsOpen, setIsEventsOpen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<(typeof PLAYBACK_SPEEDS)[number]>(1);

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
    setTimelineIndex(0);
    setIsPlaying(false);
  }

  function applyPreset(preset: ScenarioPreset) {
    const nextConfig = normalizeWorldConfig({
      ...DEFAULT_WORLD_CONFIG,
      ...preset.config,
    });

    setSelectedPresetId(preset.id);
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
    setIsSettingsOpen(false);
  }

  function randomizeSeed() {
    const nextConfig = normalizeWorldConfig({
      ...draftConfig,
      seed: Math.floor(Math.random() * 1_000_000_000),
    });

    setDraftConfig(nextConfig);
  }

  function randomizeAndGenerate() {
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

  function resetDraftToCurrent() {
    setDraftConfig(activeConfig);
    setSimulationConfig((current) => ({
      ...current,
      world: activeConfig,
    }));
  }

  function resetDraftToDefaults() {
    setDraftConfig(DEFAULT_WORLD_CONFIG);
    setSimulationConfig(DEFAULT_SIMULATION_CONFIG);
    setSelectedPresetId(SCENARIO_PRESETS[0].id);
  }

  function applyNextSimulation(current: SimulationState) {
    const next = stepSimulation(current, {
      ...simulationConfig,
      simulationSpeed: playbackSpeed,
    });

    setHistory((existing) => {
      if (existing[existing.length - 1]?.year === next.year) {
        return existing;
      }

      const nextHistory = [...existing, next];
      setTimelineIndex(nextHistory.length - 1);
      return nextHistory;
    });

    return next;
  }

  function advanceYear() {
    setSimulation((current) => applyNextSimulation(current));
  }

  function rewindToStart() {
    const first = history[0];
    if (!first) {
      return;
    }

    setIsPlaying(false);
    setTimelineIndex(0);
    setSimulation(first);
  }

  function scrubHistory(index: number) {
    const next = history[index];
    if (!next) {
      return;
    }

    setIsPlaying(false);
    setTimelineIndex(index);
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
    }, 220 / playbackSpeed);

    return () => window.clearInterval(intervalId);
  }, [isPlaying, playbackSpeed, simulationConfig]);

  const snapshot = snapshotSimulation(simulation);
  const currentPreset =
    SCENARIO_PRESETS.find((preset) => preset.id === selectedPresetId) ?? SCENARIO_PRESETS[0];
  const recentEvents = [...simulation.events].slice(-5).reverse();
  const overlayLabel =
    OVERLAY_OPTIONS.find((option) => option.value === overlayMode)?.label ?? overlayMode;
  const metrics = [
    { label: 'Population', value: String(snapshot.population) },
    { label: 'Civilisations', value: String(snapshot.civilizationCount) },
    { label: 'Wars', value: String(snapshot.activeWars) },
    { label: 'Ruins', value: String(snapshot.ruinCount) },
  ];

  return (
    <main className="shell observer-shell">
      <header className="observer-topbar">
        <div className="brand-block">
          <p className="eyebrow">Epoch</p>
          <h1>{appCopy.title}</h1>
        </div>

        <div className="topbar-center">
          <span className="status-chip">{currentPreset.name}</span>
          <span className="status-chip">Seed {activeConfig.seed}</span>
          <span className="status-chip">{overlayLabel}</span>
        </div>

        <div className="topbar-actions">
          <button type="button" className="button" onClick={() => setIsEventsOpen((value) => !value)}>
            Events
          </button>
          <button type="button" className="button" onClick={randomizeAndGenerate}>
            New World
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => setIsSettingsOpen((value) => !value)}
          >
            Settings
          </button>
        </div>
      </header>

      <section className="observer-stage">
        <div className="map-stage">
          <div className="map-overlay map-overlay-left">
            <p className="map-label">Observer</p>
            <strong>Year {simulation.year}</strong>
            <span>{overlayLabel}</span>
          </div>

          <div className="map-overlay map-overlay-right">
            {metrics.map((metric) => (
              <div key={metric.label} className="metric-chip">
                <span>{metric.label}</span>
                <strong>{metric.value}</strong>
              </div>
            ))}
          </div>

          <div className="overlay-switcher">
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

          <div className="map-canvas-wrap">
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

          <aside className={isEventsOpen ? 'events-flyout events-flyout-open' : 'events-flyout'}>
            <div className="flyout-header">
              <p className="map-label">Recent Events</p>
              <button type="button" className="button button-ghost" onClick={() => setIsEventsOpen(false)}>
                Close
              </button>
            </div>
            <div className="event-stack">
              {recentEvents.map((event) => (
                <article key={event.id} className="event-line">
                  <span className="event-year">Year {event.year}</span>
                  <p>{event.description}</p>
                </article>
              ))}
            </div>
          </aside>

          <aside className={isSettingsOpen ? 'settings-drawer settings-drawer-open' : 'settings-drawer'}>
            <div className="drawer-header">
              <div>
                <p className="map-label">Settings</p>
                <strong>{currentPreset.name}</strong>
              </div>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setIsSettingsOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="drawer-body">
              <section className="drawer-section">
                <h2>Presets</h2>
                <div className="preset-list">
                  {SCENARIO_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={preset.id === selectedPresetId ? 'preset-pill preset-pill-active' : 'preset-pill'}
                      onClick={() => applyPreset(preset)}
                    >
                      <span>{preset.name}</span>
                      <small>{preset.description}</small>
                    </button>
                  ))}
                </div>
              </section>

              <section className="drawer-section">
                <h2>Core World</h2>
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
              </section>

              <section className="drawer-section">
                <h2>Simulation Pressure</h2>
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
              </section>

              <details className="drawer-details">
                <summary>Advanced Environment</summary>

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
              </details>
            </div>

            <div className="drawer-actions">
              <button type="button" className="button button-primary" onClick={generate}>
                Apply
              </button>
              <button type="button" className="button" onClick={resetDraftToCurrent}>
                Reset to Current
              </button>
              <button type="button" className="button" onClick={resetDraftToDefaults}>
                Defaults
              </button>
              <button type="button" className="button" onClick={randomizeSeed}>
                Randomize Seed
              </button>
            </div>
          </aside>
        </div>

        <div className="transport-bar">
          <div className="transport-actions">
            <button type="button" className="button" onClick={rewindToStart}>
              Rewind
            </button>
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
            {PLAYBACK_SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                className={speed === playbackSpeed ? 'chip chip-active' : 'chip'}
                onClick={() => setPlaybackSpeed(speed)}
              >
                {speed}x
              </button>
            ))}
          </div>

          <div className="transport-timeline">
            <span className="transport-year">{simulation.year}</span>
            <input
              className="timeline-slider"
              type="range"
              min="0"
              max={Math.max(0, history.length - 1)}
              step="1"
              value={timelineIndex}
              onChange={(event) => scrubHistory(Number(event.target.value))}
            />
            <span className="transport-year">{simulation.maxYear}</span>
          </div>
        </div>
      </section>
    </main>
  );
}
