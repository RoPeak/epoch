import { useEffect, useRef, useState } from 'react';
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
import type {
  Civilization,
  OverlayMode,
  ScenarioPreset,
  SimulationConfig,
  SimulationState,
  TimelineEvent,
  WorldConfig,
} from './sim/types';

const OVERLAY_OPTIONS: Array<{ label: string; value: OverlayMode }> = [
  { label: 'Borders', value: 'borders' },
  { label: 'Biomes', value: 'biome' },
  { label: 'Elevation', value: 'elevation' },
  { label: 'Temperature', value: 'temperature' },
  { label: 'Fertility', value: 'fertility' },
  { label: 'Resources', value: 'resources' },
];

const PLAYBACK_SPEEDS = [1, 2, 4] as const;
const BASE_PLAYBACK_INTERVAL_MS = 700;
const EVENT_CALLOUT_DURATION_MS = 5000;

type LegendScale = {
  gradient: string;
  lowLabel: string;
  highLabel: string;
};

type OverlayLegend = {
  title: string;
  hint: string;
  items?: Array<{ label: string; color: string }>;
  scale?: LegendScale;
};

type RunSummary = {
  completedYear: number;
  peakPopulation: { value: number; year: number };
  peakCivilizations: { value: number; year: number };
  warsStarted: number;
  collapseEvents: number;
  destroyedCivilizations: number;
  longestLivedCivilization: { name: string; years: number } | null;
  dominantEndingPower: { name: string; settlements: number } | null;
};

function buildOverlayLegend(overlayMode: OverlayMode, civilizations: Civilization[]): OverlayLegend {
  switch (overlayMode) {
    case 'borders':
      return {
        title: 'Political Map',
        hint: 'Territory, contested frontiers, and war zones.',
        items: [
          { label: 'Water', color: 'rgb(25 76 122)' },
          { label: 'Contested', color: 'rgb(223 177 82)' },
          { label: 'Warfront', color: 'rgb(204 71 71)' },
          ...civilizations.slice(0, 3).map((civilization) => ({
            label: civilization.name,
            color: civilization.color,
          })),
        ],
      };
    case 'biome':
      return {
        title: 'Biome Map',
        hint: 'Terrain classes with rivers glowing over the top.',
        items: [
          { label: 'Ocean', color: 'rgb(25 76 122)' },
          { label: 'Shoals', color: 'rgb(60 126 176)' },
          { label: 'Wetland', color: 'rgb(72 125 94)' },
          { label: 'Plains', color: 'rgb(168 176 105)' },
          { label: 'Forest', color: 'rgb(57 103 72)' },
          { label: 'Steppe', color: 'rgb(143 126 85)' },
          { label: 'Desert', color: 'rgb(194 168 112)' },
          { label: 'Tundra', color: 'rgb(151 164 170)' },
          { label: 'Alpine', color: 'rgb(115 122 138)' },
        ],
      };
    case 'elevation':
      return {
        title: 'Elevation',
        hint: 'Blue lowlands to pale peaks.',
        scale: {
          gradient: 'linear-gradient(90deg, rgb(37 74 122) 0%, rgb(229 227 214) 100%)',
          lowLabel: 'Low',
          highLabel: 'High',
        },
      };
    case 'temperature':
      return {
        title: 'Temperature',
        hint: 'Cool regions to hotter belts.',
        scale: {
          gradient: 'linear-gradient(90deg, rgb(72 118 176) 0%, rgb(214 129 78) 100%)',
          lowLabel: 'Cold',
          highLabel: 'Hot',
        },
      };
    case 'fertility':
      return {
        title: 'Fertility',
        hint: 'Poor land to rich growing ground.',
        scale: {
          gradient: 'linear-gradient(90deg, rgb(97 72 54) 0%, rgb(145 191 105) 100%)',
          lowLabel: 'Thin',
          highLabel: 'Rich',
        },
      };
    case 'resources':
      return {
        title: 'Resources',
        hint: 'Sparse deposits to dense reserves.',
        scale: {
          gradient: 'linear-gradient(90deg, rgb(74 85 102) 0%, rgb(216 178 94) 100%)',
          lowLabel: 'Sparse',
          highLabel: 'Dense',
        },
      };
    default:
      return {
        title: 'Map',
        hint: '',
      };
  }
}

function isMajorEvent(event: TimelineEvent) {
  return (
    event.severity === 'high' ||
    event.type === 'war-start' ||
    event.type === 'civilization-falls' ||
    event.type === 'collapse'
  );
}

function buildRunSummary(
  history: SimulationState[],
  eventArchive: TimelineEvent[],
  completedYear: number,
): RunSummary {
  const completedState =
    [...history].reverse().find((state) => state.year <= completedYear) ?? history[history.length - 1];
  const peakPopulationState = history.reduce((best, state) =>
    state.totalPopulation > best.totalPopulation ? state : best,
  );
  const peakCivilizationState = history.reduce((best, state) =>
    state.civilizations.length > best.civilizations.length ? state : best,
  );
  const civilizationSpans = new Map<string, { name: string; firstYear: number; lastYear: number }>();

  for (const state of history) {
    for (const civilization of state.civilizations) {
      const existing = civilizationSpans.get(civilization.id);

      if (!existing) {
        civilizationSpans.set(civilization.id, {
          name: civilization.name,
          firstYear: state.year,
          lastYear: state.year,
        });
        continue;
      }

      existing.lastYear = state.year;
    }
  }

  let longestLivedCivilization: RunSummary['longestLivedCivilization'] = null;

  for (const span of civilizationSpans.values()) {
    const years = span.lastYear - span.firstYear + 1;

    if (!longestLivedCivilization || years > longestLivedCivilization.years) {
      longestLivedCivilization = {
        name: span.name,
        years,
      };
    }
  }

  const dominantEndingPower =
    [...completedState.civilizations]
      .map((civilization) => ({
        name: civilization.name,
        settlements: completedState.settlements.filter(
          (settlement) => settlement.civilizationId === civilization.id,
        ).length,
      }))
      .sort((left, right) => right.settlements - left.settlements)[0] ?? null;

  return {
    completedYear,
    peakPopulation: {
      value: peakPopulationState.totalPopulation,
      year: peakPopulationState.year,
    },
    peakCivilizations: {
      value: peakCivilizationState.civilizations.length,
      year: peakCivilizationState.year,
    },
    warsStarted: eventArchive.filter((event) => event.type === 'war-start').length,
    collapseEvents: eventArchive.filter((event) => event.type === 'collapse').length,
    destroyedCivilizations: eventArchive.filter((event) => event.type === 'civilization-falls').length,
    longestLivedCivilization,
    dominantEndingPower,
  };
}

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
  const [eventArchive, setEventArchive] = useState<TimelineEvent[]>(initial.simulation.events);
  const [timelineIndex, setTimelineIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isEventsOpen, setIsEventsOpen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<(typeof PLAYBACK_SPEEDS)[number]>(1);
  const [calloutEvent, setCalloutEvent] = useState<TimelineEvent | null>(null);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [summaryTargetYear, setSummaryTargetYear] = useState(initial.simulation.maxYear);
  const lastYearRef = useRef(initial.simulation.year);
  const archivedEventIdsRef = useRef(new Set(initial.simulation.events.map((event) => event.id)));
  const calloutTimeoutRef = useRef<number | null>(null);
  const summarizedYearRef = useRef<number | null>(null);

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
    setEventArchive(nextState.events);
    setTimelineIndex(0);
    setIsPlaying(false);
    setCalloutEvent(null);
    setRunSummary(null);
    setSummaryTargetYear(nextState.maxYear);
    archivedEventIdsRef.current = new Set(nextState.events.map((event) => event.id));
    summarizedYearRef.current = null;
    lastYearRef.current = nextState.year;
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
    setRunSummary(null);
    setTimelineIndex(0);
    setSimulation(first);
  }

  function scrubHistory(index: number) {
    const next = history[index];
    if (!next) {
      return;
    }

    setIsPlaying(false);
    setRunSummary(null);
    setTimelineIndex(index);
    setSimulation(next);
  }

  function continueEra() {
    const extension = Math.max(120, simulationConfig.maxYears);

    setRunSummary(null);
    setSummaryTargetYear((current) => current + extension);
    summarizedYearRef.current = null;
    setHistory((existing) => {
      if (existing.length === 0) {
        return existing;
      }

      const nextHistory = [...existing];
      const last = nextHistory[nextHistory.length - 1];
      nextHistory[nextHistory.length - 1] = {
        ...last,
        maxYear: last.maxYear + extension,
      };
      return nextHistory;
    });
    setSimulation((current) => ({
      ...current,
      maxYear: current.maxYear + extension,
    }));
    setIsPlaying(true);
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
    }, BASE_PLAYBACK_INTERVAL_MS / playbackSpeed);

    return () => window.clearInterval(intervalId);
  }, [isPlaying, playbackSpeed, simulationConfig]);

  const snapshot = snapshotSimulation(simulation);
  const currentPreset =
    SCENARIO_PRESETS.find((preset) => preset.id === selectedPresetId) ?? SCENARIO_PRESETS[0];
  const recentEvents = [...simulation.events].slice(-5).reverse();
  const overlayLabel =
    OVERLAY_OPTIONS.find((option) => option.value === overlayMode)?.label ?? overlayMode;
  const overlayLegend = buildOverlayLegend(overlayMode, simulation.civilizations);
  const metrics = [
    { label: 'Population', value: String(snapshot.population) },
    { label: 'Civilisations', value: String(snapshot.civilizationCount) },
    { label: 'Wars', value: String(snapshot.activeWars) },
    { label: 'Ruins', value: String(snapshot.ruinCount) },
  ];

  useEffect(() => {
    const previousYear = lastYearRef.current;

    if (simulation.year <= previousYear) {
      lastYearRef.current = simulation.year;
      return;
    }

    const unseenEvents = simulation.events.filter((event) => !archivedEventIdsRef.current.has(event.id));

    if (unseenEvents.length > 0) {
      setEventArchive((current) => [...current, ...unseenEvents]);
    }

    for (const event of unseenEvents) {
      archivedEventIdsRef.current.add(event.id);
    }

    const newMajorEvents = unseenEvents.filter(isMajorEvent);

    if (newMajorEvents.length > 0) {
      const latestEvent = newMajorEvents[newMajorEvents.length - 1];
      setCalloutEvent(latestEvent);

      if (calloutTimeoutRef.current !== null) {
        window.clearTimeout(calloutTimeoutRef.current);
      }

      calloutTimeoutRef.current = window.setTimeout(() => {
        setCalloutEvent((current) => (current?.id === latestEvent.id ? null : current));
      }, EVENT_CALLOUT_DURATION_MS);
    }

    lastYearRef.current = simulation.year;
  }, [simulation.events, simulation.year]);

  useEffect(() => {
    if (simulation.year < summaryTargetYear) {
      return;
    }

    if (summarizedYearRef.current === summaryTargetYear) {
      return;
    }

    setIsPlaying(false);
    const archivedEventIds = new Set(eventArchive.map((event) => event.id));
    const mergedEventArchive = [
      ...eventArchive,
      ...simulation.events.filter((event) => !archivedEventIds.has(event.id)),
    ];
    setRunSummary(buildRunSummary(history, mergedEventArchive, summaryTargetYear));
    summarizedYearRef.current = summaryTargetYear;
  }, [eventArchive, history, simulation.events, simulation.year, summaryTargetYear]);

  useEffect(
    () => () => {
      if (calloutTimeoutRef.current !== null) {
        window.clearTimeout(calloutTimeoutRef.current);
      }
    },
    [],
  );

  return (
    <main className="shell observer-shell">
      <header className="observer-topbar">
        <div className="brand-block">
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

          <div className="map-legend">
            <div className="legend-header">
              <p className="map-label">Key</p>
              <strong>{overlayLegend.title}</strong>
              <span>{overlayLegend.hint}</span>
            </div>

            {overlayLegend.scale ? (
              <div className="legend-scale">
                <div
                  className="legend-scale-bar"
                  style={{ backgroundImage: overlayLegend.scale.gradient }}
                />
                <div className="legend-scale-labels">
                  <span>{overlayLegend.scale.lowLabel}</span>
                  <span>{overlayLegend.scale.highLabel}</span>
                </div>
              </div>
            ) : null}

            {overlayLegend.items ? (
              <div className="legend-items">
                {overlayLegend.items.map((item) => (
                  <div key={item.label} className="legend-item">
                    <span className="legend-swatch" style={{ backgroundColor: item.color }} />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {calloutEvent ? (
            <div className={`event-callout event-callout-${calloutEvent.severity}`}>
              <p className="map-label">
                Year {calloutEvent.year} | {calloutEvent.type.replace('-', ' ')}
              </p>
              <strong>{calloutEvent.description}</strong>
            </div>
          ) : null}

          {runSummary ? (
            <section className="summary-card">
              <p className="map-label">World Summary</p>
              <h2>Age Complete</h2>
              <p className="summary-intro">
                The current age closed at year {runSummary.completedYear}. You can inspect the map,
                rewind this run, or continue the same world into a longer era.
              </p>

              <div className="summary-grid">
                <div className="summary-stat">
                  <span>Peak population</span>
                  <strong>{runSummary.peakPopulation.value}</strong>
                  <small>Year {runSummary.peakPopulation.year}</small>
                </div>
                <div className="summary-stat">
                  <span>Peak civilisations</span>
                  <strong>{runSummary.peakCivilizations.value}</strong>
                  <small>Year {runSummary.peakCivilizations.year}</small>
                </div>
                <div className="summary-stat">
                  <span>Wars begun</span>
                  <strong>{runSummary.warsStarted}</strong>
                  <small>Across the full era</small>
                </div>
                <div className="summary-stat">
                  <span>Cities lost</span>
                  <strong>{runSummary.collapseEvents}</strong>
                  <small>Collapse into ruin</small>
                </div>
                <div className="summary-stat">
                  <span>Realms ended</span>
                  <strong>{runSummary.destroyedCivilizations}</strong>
                  <small>Disappeared from the map</small>
                </div>
                <div className="summary-stat">
                  <span>Longest-lived realm</span>
                  <strong>{runSummary.longestLivedCivilization?.name ?? 'None'}</strong>
                  <small>
                    {runSummary.longestLivedCivilization ?
                      `${runSummary.longestLivedCivilization.years} years`
                    : 'No stable realm'}
                  </small>
                </div>
                <div className="summary-stat summary-stat-wide">
                  <span>Dominant ending power</span>
                  <strong>{runSummary.dominantEndingPower?.name ?? 'Fragmented world'}</strong>
                  <small>
                    {runSummary.dominantEndingPower ?
                      `${runSummary.dominantEndingPower.settlements} active settlements`
                    : 'No clear survivor'}
                  </small>
                </div>
              </div>

              <div className="summary-actions">
                <button type="button" className="button button-primary" onClick={continueEra}>
                  Continue +{Math.max(120, simulationConfig.maxYears)} years
                </button>
                <button type="button" className="button" onClick={rewindToStart}>
                  Rewind
                </button>
                <button type="button" className="button" onClick={replaySeed}>
                  Restart World
                </button>
                <button type="button" className="button" onClick={() => setRunSummary(null)}>
                  Close
                </button>
              </div>
            </section>
          ) : null}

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
                    min="180"
                    max="1200"
                    step="20"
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
