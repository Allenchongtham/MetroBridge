/**
 * Shape of the control-room store (brief Section 10). Normalised by ID; KPIs are derived in
 * selectors, never stored.
 */
import type { ScenarioId } from '@/data/scenarios/scenarioTypes';
import type { StreamStatus } from '@/lib/stream/DataStream';
import type {
  AssignmentStatus,
  BusClass,
  DemoTrigger,
  DeployDecision,
  DeploymentPlan,
  DiversionCost,
  Escalation,
  IncidentSummary,
  MetroStatus,
  PassengerInfo,
  PipelineStats,
  RebalanceSuggestion,
  StationId,
  StationStatus,
} from '@/types/contracts';

export type IncidentPhase = 'normal' | 'assessing' | 'deploying' | 'live' | 'recovery' | 'resolved';

export interface HistoryPoint {
  ts: string;
  waiting: number;
}

export interface StationState {
  id: StationId;
  waiting: number;
  growthPerMin: number;
  destSplit: Record<string, number>;
  status: StationStatus;
  estWaitMin?: number;
  gateEntries?: number;
  gateExits?: number;
  updatedAt?: string;
  /** Downsampled waiting history (one point per simulated minute). */
  history: HistoryPoint[];
  boardedTotal: number;
}

export interface BusState {
  id: string;
  // bus-telemetry
  lat?: number;
  lng?: number;
  heading?: number;
  speedKmh?: number;
  telemetryAt?: string;
  // bus-pool
  busClass?: BusClass;
  route?: string;
  depot?: string;
  loadPct?: number;
  etaByStation: Partial<Record<StationId, number>>;
  diversionCost?: DiversionCost;
  trusted: boolean;
  lastGpsTs?: string;
  poolReasons: string[];
  // bus-assignments
  corridorId?: string;
  assignmentStatus?: AssignmentStatus;
  // shuttle-tracking
  nextStation?: StationId;
  etaMin?: number;
  delayMin: number;
  boardedTotal: number;
}

export interface CorridorState {
  id: string;
  stops: StationId[];
  waiting: number;
  busesNeeded: number;
}

export type PlanStatus = 'proposed' | 'editing' | 'approving' | 'approved' | 'rejected';

export interface PlanState extends DeploymentPlan {
  status: PlanStatus;
  /** Local reassignments while editing: bus → corridor (null = remove from plan). */
  edits: Record<string, string | null>;
  /** True after the UI sent edits and is waiting for the recalculated plan. */
  awaitingRecalc: boolean;
  /** The plan changed underneath the controller before approval. */
  conflict?: { changedBusIds: string[]; at: string };
  receivedAt: string;
}

export interface SuggestionState extends RebalanceSuggestion {
  status: 'pending' | 'accepted' | 'dismissed';
  receivedAt: string;
}

export interface EscalationState extends Escalation {
  receivedAt: string;
  acknowledged: boolean;
}

export interface PipelineStageState extends PipelineStats {
  receivedAt: string;
}

export type TimelineKind =
  'metro' | 'demand' | 'decision' | 'plan' | 'action' | 'bus' | 'alert' | 'rebalance' | 'system';

export interface TimelineEvent {
  id: string;
  ts: string;
  kind: TimelineKind;
  tone: 'info' | 'success' | 'warning' | 'critical' | 'neutral';
  message: string;
  target?: { kind: 'station' | 'bus' | 'corridor'; id: string };
}

export interface Toast {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  description?: string;
  target?: { kind: 'station' | 'bus'; id: string };
  /** What the toast is about (e.g. a suggestion ID), so it can be withdrawn once handled. */
  ref?: string;
}

export type DockTab = 'timeline' | 'pipeline' | 'pool';
export type MapLayerId = 'corridors' | 'etaLines' | 'depots' | 'protectedRoutes';
export type Theme = 'dark' | 'light';

export interface UiState {
  selected?: { kind: 'station' | 'bus' | 'corridor'; id: string };
  dockTab: DockTab;
  dockCollapsed: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  theme: Theme;
  demoControlsOpen: boolean;
  passengerPreviewOpen: boolean;
  /** Station shown in the passenger preview. */
  passengerStationId?: StationId;
  pipelineStageOpen?: string;
  rejectDialogOpen: boolean;
  stationSort: 'line' | 'severity';
  mapLayers: Record<MapLayerId, boolean>;
  busSearchFocusToken: number;
  /** Request to centre the map on a station or bus (token changes on each request). */
  mapFocus?: { kind: 'station' | 'bus'; id: string; token: number };
}

export interface DemoState {
  scenarioId: ScenarioId;
  playing: boolean;
  speed: number;
  seed: number;
  /** Demo trigger the scenario was started with (quick buttons), if any. */
  startTrigger?: DemoTrigger;
}

export interface ControlRoomState {
  connection: StreamStatus;
  connectionMessage?: string;
  simClock: { now?: string };
  incident: {
    id?: string;
    phase: IncidentPhase;
    metro?: MetroStatus;
    affected: StationId[];
    severity?: 'low' | 'medium' | 'high';
    decision?: DeployDecision;
    startedAt?: string;
    restoredAt?: string;
  };
  stations: Record<StationId, StationState>;
  buses: Record<string, BusState>;
  corridors: Record<string, CorridorState>;
  plan?: PlanState;
  suggestions: Record<string, SuggestionState>;
  escalations: EscalationState[];
  passengerInfo: Partial<Record<StationId, PassengerInfo>>;
  pipeline: Record<string, PipelineStageState>;
  timeline: TimelineEvent[];
  toasts: Toast[];
  summary?: IncidentSummary;
  /** Total stranded over time (for the summary chart). */
  totalHistory: HistoryPoint[];
  movedTotal: number;
  invalidMessages: number;
  /** Wall-clock ms of the last message received; null until the first one (loading state). */
  lastMessageAt: number | null;
  ui: UiState;
  demo: DemoState;
}
