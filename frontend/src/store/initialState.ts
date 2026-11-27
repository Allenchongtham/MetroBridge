import { DEFAULT_SCENARIO_ID } from '@/data/scenarios/scenarioCatalog';
import { STATIONS } from '@/data/network/networkData';
import { DEFAULT_SEED, DEFAULT_SPEED } from '@/lib/stream/MockStream';
import type { StationId } from '@/types/contracts';
import type { ControlRoomState, StationState, UiState } from './storeTypes';

export function createStationState(id: StationId): StationState {
  return {
    id,
    waiting: 0,
    growthPerMin: 0,
    destSplit: {},
    status: 'normal',
    history: [],
    boardedTotal: 0,
  };
}

const initialUi: UiState = {
  dockTab: 'pipeline',
  dockCollapsed: false,
  leftCollapsed: false,
  rightCollapsed: false,
  theme: 'dark',
  demoControlsOpen: false,
  passengerPreviewOpen: false,
  rejectDialogOpen: false,
  stationSort: 'line',
  mapLayers: { corridors: true, etaLines: true, depots: true, protectedRoutes: true },
  busSearchFocusToken: 0,
};

/** Live-data part of the state (cleared when a scenario is reloaded). */
export function createSessionState(): Omit<ControlRoomState, 'ui' | 'demo' | 'connection'> {
  return {
    connectionMessage: undefined,
    simClock: {},
    incident: { phase: 'normal', affected: [] },
    stations: Object.fromEntries(STATIONS.map((s) => [s.id, createStationState(s.id)])) as Record<
      StationId,
      StationState
    >,
    buses: {},
    corridors: {},
    plan: undefined,
    suggestions: {},
    escalations: [],
    passengerInfo: {},
    pipeline: {},
    timeline: [],
    toasts: [],
    summary: undefined,
    totalHistory: [],
    movedTotal: 0,
    invalidMessages: 0,
    lastMessageAt: null,
  };
}

export function createInitialState(): ControlRoomState {
  return {
    connection: 'connecting',
    ...createSessionState(),
    ui: { ...initialUi },
    demo: {
      scenarioId: DEFAULT_SCENARIO_ID,
      playing: true,
      speed: DEFAULT_SPEED,
      seed: DEFAULT_SEED,
    },
  };
}
