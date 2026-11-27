/**
 * MockWorld: a small, deterministic simulation of the metro line, stations and bus fleet that
 * runs in the browser before the real simulator + Condense pipeline exist.
 *
 * It stands in for the outputs Condense will produce later (demand estimates, decisions, plans,
 * tracking, rebalancing, escalations, summary) and emits them as contract envelopes. None of
 * this logic ships to production: in live mode the same envelopes come from the backend.
 */
import busFleetJson from '@/data/mock/busFleet.json';
import {
  BUS_ROUTE_BY_ID,
  DEPOT_BY_ID,
  METRO_LINE_NAME,
  STATIONS,
  STATION_BY_ID,
  stationName,
} from '@/data/network/networkData';
import type {
  CorridorSpec,
  PlanSpec,
  ScenarioDefinition,
  ScenarioStep,
} from '@/data/scenarios/scenarioTypes';
import { distanceKm, headingDeg, lerp, type LatLng } from '@/lib/geo';
import { istTimeToMs, toIstIso } from '@/lib/format';
import type {
  AssignmentStatus,
  BusClass,
  DeployDecision,
  DiversionCost,
  Envelope,
  EnvelopeData,
  EnvelopeType,
  MetroStatus,
  StationId,
  StationStatus,
} from '@/types/contracts';
import { createSeededRandom } from './seededRandom';

// ---------------------------------------------------------------------------
// Tunable simulation constants
// ---------------------------------------------------------------------------
const SHUTTLE_SPEED_KMH = 30;
const ROUTE_SPEED_KMH = 18;
const SHUTTLE_CAPACITY = 80;
const DWELL_SEC = 45;
/** Share of a waiting crowd per minute that gives up and finds another way (autos, cabs, walking). */
const DISPERSAL_PER_MIN = 0.03;
/** After the metro is restored, crowds drain quickly back into the stations. */
const RESTORED_DRAIN_PER_MIN = 0.18;
/** Partial service: trains still run at reduced frequency and carry part of the queue. */
const PARTIAL_DRAIN_PER_MIN = 0.1;
/** A bus whose GPS has not updated for this long is untrusted. */
const STALE_AFTER_MS = 60_000;
const CRITICAL_RATIO = 0.3;
/** A queue below this is not a problem; a cleared station must exceed the higher bar to re-open. */
const BUILDING_MIN_WAITING = 100;
const REOPEN_MIN_WAITING = 150;
const MAX_REBALANCES = 2;

interface FleetRecord {
  id: string;
  class: BusClass;
  route?: string;
  depot?: string;
  loadPct: number;
  lat: number;
  lng: number;
  staleGps?: boolean;
}

type BusMode = 'parked' | 'route' | 'to_corridor' | 'shuttle' | 'returning';

export interface StationSim {
  id: StationId;
  waiting: number;
  /** Surge of people pushed out of trains / arriving; decays exponentially. */
  surgePerMin: number;
  surgeDecayPerMin: number;
  /** Steady arrivals while the line stays down. */
  baseInflowPerMin: number;
  destSplit: Record<string, number>;
  status: StationStatus;
  affected: boolean;
  growthPerMin: number;
  boardRatePerMin: number;
  boardedSinceSample: number;
  waitingAtSample: number;
  gateEntries: number;
  gateExits: number;
}

export interface BusSim {
  id: string;
  busClass: BusClass;
  route?: string;
  depot?: string;
  loadPct: number;
  pos: LatLng;
  home: LatLng;
  heading: number;
  speedKmh: number;
  mode: BusMode;
  /** Waypoints still to visit; the bus drives to path[0]. */
  path: LatLng[];
  routeForward: boolean;
  corridorId?: string;
  stopIdx: number;
  stopForward: boolean;
  dwellSec: number;
  onboard: number;
  assignment?: AssignmentStatus;
  lastGpsMs: number;
  gpsFrozen: boolean;
  delayMin: number;
  slowUntilMs: number;
  moved: boolean;
}

interface RebalanceState {
  id: string;
  from: string;
  to: string;
  busIds: string[];
}

export interface WorldStats {
  disruptionStartMs?: number;
  planPublishedMs?: number;
  approvedMs?: number;
  restoredMs?: number;
  peakStranded: number;
  moved: number;
  waitWeightedSum: number;
  waitWeightTime: number;
  rebalancesAccepted: number;
}

export interface MockWorldOptions {
  scenario: ScenarioDefinition;
  seed: number;
  emit: (msg: Envelope) => void;
}

export class MockWorld {
  readonly scenario: ScenarioDefinition;
  nowMs: number;
  readonly startMs: number;
  stations: Record<StationId, StationSim>;
  buses: BusSim[];
  metro: MetroStatus = { status: 'normal', line: METRO_LINE_NAME };
  incidentId?: string;
  corridors: CorridorSpec[] = [];
  plan?: PlanSpec;
  planApproved = false;
  /** True while a recommended plan waits for the controller (MockStream slows to 1×). */
  awaitingApproval = false;
  stats: WorldStats = {
    peakStranded: 0,
    moved: 0,
    waitWeightedSum: 0,
    waitWeightTime: 0,
    rebalancesAccepted: 0,
  };
  summaryEmitted = false;

  private emitFn: (msg: Envelope) => void;
  private random: () => number;
  private firedSteps = new Set<string>();
  /** Scenario steps plus steps added at runtime (e.g. re-planning after a rejection). */
  private steps: ScenarioStep[];
  private deployedIds = new Set<string>();
  private pendingRebalance?: RebalanceState;
  private rebalanceCount = 0;
  private rebalanceCooldownUntil = 0;
  private escalationsRaised = new Set<string>();
  private planRevision = 1;

  constructor(options: MockWorldOptions) {
    this.scenario = options.scenario;
    this.emitFn = options.emit;
    this.random = createSeededRandom(options.seed);
    this.startMs = istTimeToMs(options.scenario.date, options.scenario.startTime);
    this.nowMs = this.startMs;
    this.steps = [...options.scenario.steps];
    this.stations = Object.fromEntries(
      STATIONS.map((s) => [s.id, this.createStation(s.id)]),
    ) as Record<StationId, StationSim>;
    this.buses = (busFleetJson as FleetRecord[]).map((r) => this.createBus(r));
  }

  // =========================================================================
  // Time
  // =========================================================================

  get nowIso(): string {
    return toIstIso(this.nowMs);
  }

  /** Advance the simulation by `dtSec` simulated seconds (internally in ≤5 s steps). */
  step(dtSec: number): void {
    let remaining = dtSec;
    while (remaining > 0) {
      const dt = Math.min(5, remaining);
      remaining -= dt;
      this.nowMs += dt * 1000;
      this.runDueSteps();
      this.updateStations(dt);
      this.updateBuses(dt);
      this.updateStats(dt);
      this.checkRules();
    }
  }

  private runDueSteps(): void {
    const elapsedMin = (this.nowMs - this.startMs) / 60000;
    const sinceApprovalMin =
      this.stats.approvedMs !== undefined ? (this.nowMs - this.stats.approvedMs) / 60000 : -1;
    for (const step of this.steps) {
      if (this.firedSteps.has(step.id)) continue;
      const due =
        step.anchor === 'approval'
          ? sinceApprovalMin >= 0 && sinceApprovalMin >= step.atMin
          : elapsedMin >= step.atMin;
      if (due) {
        this.firedSteps.add(step.id);
        step.run(this);
      }
    }
  }

  hasFired(stepId: string): boolean {
    return this.firedSteps.has(stepId);
  }

  // =========================================================================
  // Emission helpers
  // =========================================================================

  emit<T extends EnvelopeType>(type: T, data: EnvelopeData<T>): void {
    this.emitFn({ type, ts: this.nowIso, data } as Envelope);
  }

  /** Full state snapshot, used on (re)connect and after fast-forwarding. */
  emitSnapshot(): void {
    this.emit('metro-status', this.metro);
    for (const st of Object.values(this.stations)) this.emitStationDemand(st);
    for (const bus of this.buses) {
      if (!bus.gpsFrozen) this.emitTelemetry(bus);
      this.emitBusPool(bus);
    }
    if (this.plan) {
      this.emitCorridorDemand();
      if (!this.planApproved) this.emitPlan();
      else this.emitPassengerInfo();
    }
    for (const bus of this.buses) {
      if (bus.corridorId && bus.assignment) {
        this.emit('bus-assignments', {
          bus_id: bus.id,
          corridor_id: bus.corridorId,
          status: bus.assignment,
        });
      }
    }
    this.emitTracking();
  }

  /** Periodic "fast" outputs (about once per real second). */
  emitFastTick(): void {
    for (const bus of this.buses) {
      if (bus.moved && !bus.gpsFrozen) this.emitTelemetry(bus);
      bus.moved = false;
    }
    for (const st of Object.values(this.stations)) {
      this.emit('station-gate-counts', {
        station_id: st.id,
        entries: Math.round(st.gateEntries),
        exits: Math.round(st.gateExits),
      });
      st.gateEntries = 0;
      st.gateExits = 0;
      if (st.waiting > 0 || st.status !== 'normal') this.emitStationDemand(st);
    }
    this.emitTracking();
  }

  /** Periodic "slow" outputs (every few real seconds). */
  emitSlowTick(): void {
    for (const bus of this.buses) this.emitBusPool(bus);
    if (this.plan) this.emitCorridorDemand();
    if (this.planApproved && this.metro.status !== 'normal') this.emitPassengerInfo();
    for (const st of Object.values(this.stations)) {
      if (st.waiting === 0 && st.status === 'normal') this.emitStationDemand(st);
    }
  }

  private emitTelemetry(bus: BusSim): void {
    this.emit('bus-telemetry', {
      bus_id: bus.id,
      lat: round(bus.pos[0], 5),
      lng: round(bus.pos[1], 5),
      heading: Math.round(bus.heading),
      speed: bus.mode === 'parked' || bus.dwellSec > 0 ? 0 : Math.round(bus.speedKmh),
    });
  }

  private emitStationDemand(st: StationSim): void {
    const outflow = st.boardRatePerMin + this.dispersalRate() * st.waiting;
    const estWait = st.waiting > 5 ? Math.min(60, st.waiting / Math.max(outflow, 1)) : 0;
    this.emit('station-demand', {
      station_id: st.id,
      waiting_est: Math.round(st.waiting),
      growth_per_min: Math.round(st.growthPerMin),
      dest_split: st.destSplit,
      status: st.status,
      est_wait_min: Math.round(estWait),
    });
  }

  private emitBusPool(bus: BusSim): void {
    const trusted = this.isTrusted(bus);
    this.emit('bus-pool', {
      bus_id: bus.id,
      class: bus.busClass,
      route: bus.route ? (BUS_ROUTE_BY_ID[bus.route]?.name ?? bus.route) : undefined,
      load_pct:
        bus.mode === 'shuttle' ? Math.round((bus.onboard / SHUTTLE_CAPACITY) * 100) : bus.loadPct,
      depot: bus.depot ? DEPOT_BY_ID[bus.depot]?.name : undefined,
      eta_min: this.etaToAffectedStations(bus),
      diversion_cost: this.diversionCost(bus),
      trusted,
      last_gps_ts: toIstIso(bus.lastGpsMs),
      reasons: this.poolReasons(bus, trusted),
    });
  }

  private emitTracking(): void {
    for (const bus of this.buses) {
      if (!bus.corridorId || !this.planApproved) continue;
      if (bus.assignment !== 'en_route' && bus.assignment !== 'serving') continue;
      const corridor = this.corridor(bus.corridorId);
      if (!corridor) continue;
      const next = corridor.stops[bus.stopIdx];
      this.emit('shuttle-tracking', {
        bus_id: bus.id,
        corridor_id: bus.corridorId,
        next_station: next,
        eta_min: Math.round(this.etaMinutes(bus, STATION_BY_ID[next])),
        delay_min: bus.delayMin,
      });
    }
  }

  private emitCorridorDemand(): void {
    for (const c of this.corridors) {
      const waiting = this.corridorWaiting(c);
      const buses = this.plan?.allocation[c.id]?.length ?? 0;
      this.emit('corridor-demand', {
        corridor_id: c.id,
        stops: c.stops,
        waiting: Math.round(waiting),
        buses_needed: Math.max(buses, Math.ceil(waiting / 200)),
      });
    }
  }

  emitPlan(): void {
    if (!this.plan) return;
    const plan = this.plan;
    const assignments = Object.entries(plan.allocation).flatMap(([corridorId, ids]) =>
      ids.map((id) => {
        const bus = this.bus(id)!;
        const corridor = this.corridor(corridorId)!;
        const eta = Math.round(
          this.etaMinutes(bus, STATION_BY_ID[this.nearestStop(bus, corridor).id]),
        );
        return {
          bus_id: id,
          corridor_id: corridorId,
          eta_min: eta,
          reasons: [...this.chosenReasons(bus), `✓ ETA ${eta} min`],
        };
      }),
    );
    const rejected = Object.entries(plan.rejected).map(([bus_id, reasons]) => ({
      bus_id,
      reasons,
    }));
    this.emit('deployment-plan', {
      plan_id: plan.planId,
      assignments,
      rejected,
      impact: {
        est_clear_min: this.estimateClearMinutes(),
        protected_routes: ['201', '500-D'],
        spares_remaining: this.sparesRemaining(),
      },
    });
  }

  private emitPassengerInfo(): void {
    const served = new Set(this.corridors.flatMap((c) => c.stops));
    for (const stationId of served) {
      const st = this.stations[stationId];
      if (st.waiting < 1 && !this.planApproved) continue;
      const lines = this.corridors
        .filter((c) => c.stops.includes(stationId))
        .map((c) => {
          const buses = this.buses.filter(
            (b) => b.corridorId === c.id && b.assignment !== 'released',
          );
          const terminal = c.stops[0] === stationId ? c.stops[c.stops.length - 1] : c.stops[0];
          const cycleMin = this.corridorCycleMinutes(c);
          const etas = buses
            .filter((b) => c.stops[b.stopIdx] === stationId)
            .map((b) => this.etaMinutes(b, STATION_BY_ID[stationId]));
          return {
            corridor_id: c.id,
            to: stationName(terminal),
            gate: c.gate,
            every_min: Math.max(2, Math.round(cycleMin / Math.max(buses.length, 1))),
            next_min: etas.length ? Math.round(Math.min(...etas)) : undefined,
          };
        });
      if (lines.length) this.emit('passenger-info', { station_id: stationId, lines });
    }
  }

  // =========================================================================
  // Scenario API (called by scenario steps)
  // =========================================================================

  startIncident(incidentId: string): void {
    this.incidentId = incidentId;
    this.stats.disruptionStartMs = this.nowMs;
  }

  setMetroStatus(status: MetroStatus): void {
    this.metro = status;
    this.emit('metro-status', status);
  }

  publishImpact(affected: StationId[], severity: 'low' | 'medium' | 'high'): void {
    for (const id of affected) this.stations[id].affected = true;
    this.emit('disruption-impact', {
      incident_id: this.incidentId ?? 'INC-UNKNOWN',
      affected,
      severity,
    });
  }

  /**
   * People arriving at a station that cannot continue by metro: an initial surge that decays
   * (half-life ≈ 6 min at the default rate) plus a steady trickle while the line stays down.
   */
  setStationInflow(
    id: StationId,
    inflow: { surgePerMin: number; basePerMin: number; decayPerMin?: number },
    destSplit: Record<string, number>,
  ): void {
    const st = this.stations[id];
    st.surgePerMin = inflow.surgePerMin;
    st.baseInflowPerMin = inflow.basePerMin;
    st.surgeDecayPerMin = inflow.decayPerMin ?? 0.12;
    st.destSplit = destSplit;
  }

  publishDecision(decision: DeployDecision['decision'], reasons: string[]): void {
    this.emit('deploy-decision', {
      incident_id: this.incidentId ?? 'INC-UNKNOWN',
      decision,
      reasons,
    });
  }

  publishPlan(spec: PlanSpec): void {
    this.plan = structuredClone(spec);
    // Never recommend a bus whose position can't be trusted (validate_trust → deployment_plan).
    for (const bus of this.buses) {
      if (this.isTrusted(bus)) continue;
      for (const ids of Object.values(this.plan.allocation)) {
        const i = ids.indexOf(bus.id);
        if (i >= 0) {
          ids.splice(i, 1);
          this.plan.rejected[bus.id] = ['⚠ GPS stale: excluded from plan'];
        }
      }
    }
    this.corridors = spec.corridors;
    this.stats.planPublishedMs ??= this.nowMs;
    this.awaitingApproval = true;
    this.emitCorridorDemand();
    this.emitPlan();
  }

  restoreMetro(): void {
    this.stats.restoredMs = this.nowMs;
    this.awaitingApproval = false;
    for (const st of Object.values(this.stations)) {
      st.surgePerMin = 0;
      st.baseInflowPerMin = 0;
    }
    this.setMetroStatus({
      status: 'restored',
      line: METRO_LINE_NAME,
      cause: 'Train fault cleared',
    });
    if (this.pendingRebalance) this.pendingRebalance = undefined;
  }

  /** Slow one bus down for a while and report the delay (tracking + escalation). */
  delayBus(preferredId: string, minutes: number): void {
    const bus =
      this.buses.find((b) => b.id === preferredId && b.corridorId && this.planApproved) ??
      this.buses.find((b) => b.corridorId && b.assignment === 'en_route') ??
      this.buses.find((b) => b.corridorId && this.planApproved);
    if (!bus || !bus.corridorId) return;
    bus.delayMin = minutes;
    bus.slowUntilMs = this.nowMs + minutes * 2 * 60000;
    this.raiseEscalation(`delay-${bus.id}-${Math.round(this.nowMs / 60000)}`, {
      rule: 'bus_delay',
      corridor_id: bus.corridorId,
      level: 'warning',
      message: `${bus.id} delayed +${minutes} min on ${bus.corridorId} (traffic)`,
    });
  }

  /** Freeze a bus's GPS. If the plan is still pending, the bus is dropped from it (conflict). */
  freezeBusGps(preferredId: string): void {
    const bus =
      this.buses.find((b) => b.id === preferredId && !b.gpsFrozen) ??
      this.buses.find((b) => b.corridorId && !b.gpsFrozen);
    if (!bus) return;
    bus.gpsFrozen = true;
    bus.lastGpsMs = this.nowMs - STALE_AFTER_MS - 1000;
    this.emitBusPool(bus);
    if (this.plan && !this.planApproved) {
      for (const ids of Object.values(this.plan.allocation)) {
        const i = ids.indexOf(bus.id);
        if (i >= 0) ids.splice(i, 1);
      }
      this.plan.rejected[bus.id] = ['⚠ GPS stale: excluded from plan'];
      this.planRevision += 1;
      this.emitPlan();
    } else if (bus.corridorId) {
      this.raiseEscalation(`gps-${bus.id}`, {
        rule: 'gps_stale',
        corridor_id: bus.corridorId,
        level: 'warning',
        message: `${bus.id} GPS stale; ETA on ${bus.corridorId} unreliable`,
      });
    }
  }

  // =========================================================================
  // Controller actions (from the UI via MockStream)
  // =========================================================================

  approvePlan(planId: string): boolean {
    if (!this.plan || this.planApproved || planId !== this.plan.planId) return false;
    this.planApproved = true;
    this.awaitingApproval = false;
    this.stats.approvedMs = this.nowMs;
    for (const [corridorId, ids] of Object.entries(this.plan.allocation)) {
      const corridor = this.corridor(corridorId)!;
      for (const id of ids) {
        const bus = this.bus(id);
        if (!bus || !this.isTrusted(bus) || bus.busClass === 'busy') continue;
        this.dispatchToCorridor(bus, corridor, 'assigned');
      }
    }
    // Buses that were "assigned" move off straight away.
    for (const bus of this.buses) {
      if (bus.assignment === 'assigned') this.setAssignment(bus, 'en_route');
    }
    this.emitPassengerInfo();
    return true;
  }

  editPlan(planId: string, changes: { bus_id: string; to_corridor: string | null }[]): void {
    if (!this.plan || this.planApproved || planId !== this.plan.planId) return;
    for (const change of changes) {
      const bus = this.bus(change.bus_id);
      if (!bus || bus.busClass === 'busy' || !this.isTrusted(bus)) continue;
      for (const ids of Object.values(this.plan.allocation)) {
        const i = ids.indexOf(change.bus_id);
        if (i >= 0) ids.splice(i, 1);
      }
      if (change.to_corridor && this.plan.allocation[change.to_corridor]) {
        this.plan.allocation[change.to_corridor].push(change.bus_id);
        delete this.plan.rejected[change.bus_id];
      } else {
        this.plan.rejected[change.bus_id] = ['✗ Removed by controller'];
      }
    }
    this.emitPlan();
  }

  rejectPlan(planId: string): void {
    if (!this.plan || this.planApproved || planId !== this.plan.planId) return;
    this.awaitingApproval = false;
    this.publishDecision('standby', [
      '⚠ Plan rejected by controller',
      '✓ Buses held on standby',
      '✓ Re-planning in 3 min',
    ]);
    const spec = this.plan;
    this.plan = undefined;
    const replanAt = this.nowMs + 3 * 60000;
    const stepId = `replan-${replanAt}`;
    this.steps.push({
      id: stepId,
      atMin: (replanAt - this.startMs) / 60000,
      run: (w) => {
        w.publishDecision('deploy', ['✓ Queues still rising', '✓ Revised plan ready']);
        w.publishPlan({ ...spec, planId: `${spec.planId.split('.')[0]}.R${++w.planRevision}` });
      },
    });
  }

  respondRebalance(suggestionId: string, accept: boolean): void {
    const pending = this.pendingRebalance;
    if (!pending || pending.id !== suggestionId) return;
    this.pendingRebalance = undefined;
    this.rebalanceCooldownUntil = this.nowMs + 8 * 60000;
    if (!accept) return;
    const target = this.corridor(pending.to);
    if (!target) return;
    for (const id of pending.busIds) {
      const bus = this.bus(id);
      if (!bus) continue;
      this.removeFromAllocation(id);
      this.plan?.allocation[pending.to]?.push(id);
      this.dispatchToCorridor(bus, target, 'en_route');
    }
    this.stats.rebalancesAccepted += 1;
    this.emitPassengerInfo();
  }

  /** Demo fast-forward helper: accept whatever rebalance is pending. */
  acceptPendingRebalance(): void {
    if (this.pendingRebalance) this.respondRebalance(this.pendingRebalance.id, true);
  }

  get pendingRebalanceId(): string | undefined {
    return this.pendingRebalance?.id;
  }

  closeIncident(): void {
    this.incidentId = undefined;
    this.plan = undefined;
    this.corridors = [];
    this.planApproved = false;
    for (const st of Object.values(this.stations)) Object.assign(st, this.createStation(st.id));
    for (const bus of this.buses) {
      if (bus.corridorId) this.sendHome(bus);
    }
    this.metro = { status: 'normal', line: METRO_LINE_NAME };
    this.emit('metro-status', this.metro);
  }

  // =========================================================================
  // Dynamics
  // =========================================================================

  private dispersalRate(): number {
    if (this.metro.status === 'restored') return RESTORED_DRAIN_PER_MIN;
    if (this.metro.status === 'partial') return PARTIAL_DRAIN_PER_MIN;
    return DISPERSAL_PER_MIN;
  }

  private updateStations(dt: number): void {
    const dtMin = dt / 60;
    const incidentActive = this.metro.status === 'suspended' || this.metro.status === 'partial';
    const restored = this.metro.status === 'restored';
    for (const st of Object.values(this.stations)) {
      // Normal footfall through the gates (raw input for the pipeline view).
      const basePerMin = 40 + this.random() * 30;
      const disrupted = incidentActive && st.affected;
      st.gateEntries += basePerMin * dtMin * (disrupted ? 0.4 : 1);
      st.gateExits += basePerMin * dtMin * (disrupted ? 1.6 : 1);

      const before = st.waiting;
      const inflowPerMin = st.surgePerMin + st.baseInflowPerMin;
      const inflow = inflowPerMin * dtMin * (0.9 + this.random() * 0.2);
      const dispersal = before * this.dispersalRate() * dtMin;
      st.waiting = Math.max(0, before + inflow - dispersal);
      if (st.waiting < 3 && (restored || inflowPerMin === 0)) st.waiting = 0;
      st.surgePerMin *= Math.exp(-st.surgeDecayPerMin * dtMin);

      // Rolling per-minute estimates.
      const alpha = Math.min(1, dt / 30);
      const deltaPerMin = (st.waiting - before) / dtMin;
      st.growthPerMin = st.growthPerMin + (deltaPerMin - st.growthPerMin) * alpha;
      st.boardRatePerMin += (st.boardedSinceSample / dtMin - st.boardRatePerMin) * alpha * 0.5;
      st.boardedSinceSample = 0;

      st.status = this.nextStationStatus(st, incidentActive, restored);
    }
  }

  /** Station status with hysteresis so it doesn't flicker between states. */
  private nextStationStatus(
    st: StationSim,
    incidentActive: boolean,
    restored: boolean,
  ): StationStatus {
    const prev = st.status;
    const wasAffected = prev !== 'normal';
    if (!incidentActive && !restored) return 'normal';
    const smallQueueLimit = prev === 'cleared' ? REOPEN_MIN_WAITING : BUILDING_MIN_WAITING;
    if (st.waiting < smallQueueLimit) return wasAffected ? 'cleared' : 'normal';
    if (restored) return 'recovering';
    if (prev === 'recovering' && st.growthPerMin < 25) return 'recovering';
    if (st.growthPerMin < -4 && (prev === 'critical' || prev === 'building')) return 'recovering';
    const ratio = st.waiting / STATION_BY_ID[st.id].capacity;
    return ratio >= CRITICAL_RATIO ? 'critical' : 'building';
  }

  private updateBuses(dt: number): void {
    for (const bus of this.buses) {
      if (!bus.gpsFrozen) bus.lastGpsMs = this.nowMs;
      if (bus.mode === 'parked') continue;
      if (bus.dwellSec > 0) {
        bus.dwellSec = Math.max(0, bus.dwellSec - dt);
        if (bus.dwellSec === 0) this.departStop(bus);
        continue;
      }
      const slow = this.nowMs < bus.slowUntilMs ? 0.35 : 1;
      if (this.nowMs >= bus.slowUntilMs && bus.slowUntilMs > 0 && bus.delayMin > 0) {
        bus.slowUntilMs = 0;
      }
      this.moveAlongPath(bus, (bus.speedKmh * slow * dt) / 3600);
    }
  }

  private moveAlongPath(bus: BusSim, distanceToGo: number): void {
    let remaining = distanceToGo;
    while (remaining > 0 && bus.path.length) {
      const target = bus.path[0];
      const d = distanceKm(bus.pos, target);
      if (d < 1e-6) {
        bus.path.shift();
        continue;
      }
      bus.heading = headingDeg(bus.pos, target);
      bus.moved = true;
      if (remaining >= d) {
        bus.pos = target;
        bus.path.shift();
        remaining -= d;
      } else {
        bus.pos = lerp(bus.pos, target, remaining / d);
        remaining = 0;
      }
    }
    if (!bus.path.length) this.arrive(bus);
  }

  private arrive(bus: BusSim): void {
    switch (bus.mode) {
      case 'route': {
        // Ping-pong along the regular route.
        bus.routeForward = !bus.routeForward;
        bus.path = this.routePath(bus);
        break;
      }
      case 'to_corridor':
      case 'shuttle': {
        bus.mode = 'shuttle';
        this.serveStop(bus);
        break;
      }
      case 'returning': {
        this.setAssignment(bus, 'released');
        bus.corridorId = undefined;
        bus.assignment = undefined;
        bus.delayMin = 0;
        if (bus.route && bus.busClass !== 'spare') {
          bus.mode = 'route';
          bus.path = this.routePath(bus);
        } else {
          bus.mode = 'parked';
          bus.path = [];
        }
        break;
      }
      default:
        break;
    }
  }

  /** Bus has reached corridor stop `stopIdx`: alight, board, dwell. */
  private serveStop(bus: BusSim): void {
    const corridor = bus.corridorId ? this.corridor(bus.corridorId) : undefined;
    if (!corridor) return;
    const stationId = corridor.stops[bus.stopIdx];
    const st = this.stations[stationId];
    const terminal = bus.stopIdx === 0 || bus.stopIdx === corridor.stops.length - 1;
    bus.onboard = terminal ? 0 : Math.round(bus.onboard * 0.5);
    const boarded = Math.min(Math.floor(st.waiting), SHUTTLE_CAPACITY - bus.onboard);
    if (boarded > 0) {
      st.waiting -= boarded;
      st.boardedSinceSample += boarded;
      bus.onboard += boarded;
      this.stats.moved += boarded;
      this.emit('shuttle-boardings', { bus_id: bus.id, station_id: stationId, boarded });
    }
    if (bus.assignment !== 'serving') this.setAssignment(bus, 'serving');
    bus.delayMin = 0;
    bus.dwellSec = DWELL_SEC;

    // Recovery: once the metro is back and this corridor is clear, head home.
    if (this.metro.status === 'restored' && this.corridorWaiting(corridor) < 20) {
      bus.dwellSec = 0;
      this.sendHome(bus);
    }
  }

  private departStop(bus: BusSim): void {
    const corridor = bus.corridorId ? this.corridor(bus.corridorId) : undefined;
    if (!corridor || bus.mode !== 'shuttle') return;
    const last = corridor.stops.length - 1;
    if (bus.stopIdx >= last) bus.stopForward = false;
    if (bus.stopIdx <= 0) bus.stopForward = true;
    bus.stopIdx += bus.stopForward ? 1 : -1;
    const next = STATION_BY_ID[corridor.stops[bus.stopIdx]];
    bus.path = [[next.lat, next.lng]];
  }

  private dispatchToCorridor(bus: BusSim, corridor: CorridorSpec, status: AssignmentStatus): void {
    const nearest = this.nearestStop(bus, corridor);
    this.deployedIds.add(bus.id);
    bus.corridorId = corridor.id;
    bus.mode = 'to_corridor';
    bus.speedKmh = SHUTTLE_SPEED_KMH;
    bus.stopIdx = corridor.stops.indexOf(nearest.id);
    bus.stopForward = bus.stopIdx < corridor.stops.length - 1;
    bus.dwellSec = 0;
    bus.onboard = 0;
    bus.path = [[nearest.lat, nearest.lng]];
    this.setAssignment(bus, status);
  }

  private sendHome(bus: BusSim): void {
    bus.mode = 'returning';
    bus.path = [bus.home];
    bus.onboard = 0;
    if (bus.corridorId) this.setAssignment(bus, 'returning');
  }

  private setAssignment(bus: BusSim, status: AssignmentStatus): void {
    bus.assignment = status;
    if (!bus.corridorId) return;
    this.emit('bus-assignments', { bus_id: bus.id, corridor_id: bus.corridorId, status });
  }

  private updateStats(dt: number): void {
    const stations = Object.values(this.stations);
    const total = stations.reduce((a, s) => a + s.waiting, 0);
    this.stats.peakStranded = Math.max(this.stats.peakStranded, total);
    if (this.planApproved && total > 50) {
      for (const st of stations) {
        if (st.waiting < 5) continue;
        const outflow = st.boardRatePerMin + this.dispersalRate() * st.waiting;
        const wait = Math.min(60, st.waiting / Math.max(outflow, 1));
        this.stats.waitWeightedSum += wait * st.waiting * dt;
        this.stats.waitWeightTime += st.waiting * dt;
      }
    }
  }

  // =========================================================================
  // Rules standing in for Condense transforms: rebalancer, escalations, recovery
  // =========================================================================

  private checkRules(): void {
    if (this.planApproved && this.metro.status !== 'restored') {
      this.checkRebalance();
      this.checkCrowdEscalations();
    }
    if (this.metro.status === 'restored' && !this.summaryEmitted) {
      for (const bus of this.buses) {
        if (bus.mode === 'to_corridor' && bus.corridorId) {
          const c = this.corridor(bus.corridorId);
          if (c && this.corridorWaiting(c) < 20) this.sendHome(bus);
        }
      }
      const total = Object.values(this.stations).reduce((a, s) => a + s.waiting, 0);
      const minutesSinceRestore = (this.nowMs - (this.stats.restoredMs ?? this.nowMs)) / 60000;
      if ((total < 1 && minutesSinceRestore > 4) || minutesSinceRestore > 25) this.emitSummary();
    }
  }

  private checkRebalance(): void {
    if (this.pendingRebalance || this.rebalanceCount >= MAX_REBALANCES) return;
    if (this.nowMs < this.rebalanceCooldownUntil || !this.plan) return;
    if (this.stats.approvedMs && this.nowMs - this.stats.approvedMs < 15 * 60000) return;

    const load = this.corridors.map((c) => {
      const buses = this.buses.filter((b) => b.corridorId === c.id && b.assignment !== 'released');
      return { c, buses, waiting: this.corridorWaiting(c) };
    });
    const donor = load
      .filter((l) => l.buses.length >= 2 && l.waiting < 150)
      .sort((a, b) => a.waiting - b.waiting)[0];
    const receiver = load
      .filter((l) => l !== donor && l.waiting > 500)
      .sort((a, b) => b.waiting - a.waiting)[0];
    if (!donor || !receiver) return;

    this.rebalanceCount += 1;
    const busIds = donor.buses.slice(0, 2).map((b) => b.id);
    const donorStop = stationName(donor.c.stops[0]);
    const busiest = receiver.c.stops.reduce((a, b) =>
      this.stations[a].waiting >= this.stations[b].waiting ? a : b,
    );
    this.pendingRebalance = {
      id: `REB-${this.rebalanceCount}`,
      from: donor.c.id,
      to: receiver.c.id,
      busIds,
    };
    this.emit('rebalance-suggestions', {
      suggestion_id: this.pendingRebalance.id,
      from: donor.c.id,
      to: receiver.c.id,
      bus_ids: busIds,
      reason: `${donorStop} is clearing (~${Math.round(donor.waiting)} left). Move ${busIds.length} buses ${donor.c.id} → ${receiver.c.id}; ${stationName(busiest)} still has ~${Math.round(this.stations[busiest].waiting).toLocaleString('en-IN')}.`,
    });
  }

  private checkCrowdEscalations(): void {
    for (const st of Object.values(this.stations)) {
      const cap = STATION_BY_ID[st.id].capacity;
      if (st.waiting > cap * 0.85) {
        this.raiseEscalation(`crowd-${st.id}`, {
          rule: 'crowding_threshold',
          station_id: st.id,
          level: 'critical',
          message: `${stationName(st.id)} crowding above safe level (~${Math.round(st.waiting).toLocaleString('en-IN')}). Request crowd control.`,
        });
      }
      const served = this.corridors.some((c) => c.stops.includes(st.id));
      if (
        !served &&
        st.waiting > 250 &&
        this.stats.approvedMs &&
        this.nowMs - this.stats.approvedMs > 3 * 60000
      ) {
        this.raiseEscalation(`unserved-${st.id}`, {
          rule: 'no_shuttle_coverage',
          station_id: st.id,
          level: 'warning',
          message: `${stationName(st.id)}: ~${Math.round(st.waiting)} waiting with no shuttle stop. Advise walking to the nearest corridor stop.`,
        });
      }
    }
  }

  private raiseEscalation(
    key: string,
    data: Omit<EnvelopeData<'escalations'>, 'escalation_id'>,
  ): void {
    if (this.escalationsRaised.has(key)) return;
    this.escalationsRaised.add(key);
    this.emit('escalations', { escalation_id: `ESC-${this.escalationsRaised.size}`, ...data });
  }

  emitSummary(): void {
    if (this.summaryEmitted) return;
    this.summaryEmitted = true;
    const used: Record<string, number> = {};
    for (const bus of this.buses) {
      if (this.deployedIds.has(bus.id)) used[bus.busClass] = (used[bus.busClass] ?? 0) + 1;
    }
    const start = this.stats.disruptionStartMs ?? this.startMs;
    const avgWait =
      this.stats.waitWeightTime > 0 ? this.stats.waitWeightedSum / this.stats.waitWeightTime : 0;
    this.emit('incident-summary', {
      incident_id: this.incidentId ?? 'INC-UNKNOWN',
      start: toIstIso(start),
      end: this.nowIso,
      peak_stranded: Math.round(this.stats.peakStranded),
      moved: this.stats.moved,
      avg_wait_min: Math.round(avgWait),
      time_to_plan_min: this.stats.approvedMs
        ? Math.round((this.stats.approvedMs - start) / 60000)
        : 0,
      buses_used: used,
      busy_routes_affected: this.buses.filter(
        (b) => b.busClass === 'busy' && this.deployedIds.has(b.id),
      ).length,
      rebalances: this.stats.rebalancesAccepted,
    });
    for (const st of Object.values(this.stations)) {
      st.status = 'normal';
      st.affected = false;
      st.waiting = 0;
      st.growthPerMin = 0;
      this.emitStationDemand(st);
    }
    this.metro = { status: 'normal', line: METRO_LINE_NAME };
    this.emit('metro-status', this.metro);
  }

  // =========================================================================
  // Lookups and estimates
  // =========================================================================

  bus(id: string): BusSim | undefined {
    return this.buses.find((b) => b.id === id);
  }

  corridor(id: string): CorridorSpec | undefined {
    return this.corridors.find((c) => c.id === id);
  }

  corridorWaiting(c: CorridorSpec): number {
    return c.stops.reduce(
      (sum, id) => sum + this.stations[id].waiting * (c.demandShare[id] ?? 0),
      0,
    );
  }

  totalWaiting(): number {
    return Object.values(this.stations).reduce((a, s) => a + s.waiting, 0);
  }

  isTrusted(bus: BusSim): boolean {
    return this.nowMs - bus.lastGpsMs <= STALE_AFTER_MS;
  }

  private removeFromAllocation(busId: string): void {
    if (!this.plan) return;
    for (const ids of Object.values(this.plan.allocation)) {
      const i = ids.indexOf(busId);
      if (i >= 0) ids.splice(i, 1);
    }
  }

  private nearestStop(bus: BusSim, corridor: CorridorSpec) {
    return corridor.stops
      .map((id) => STATION_BY_ID[id])
      .reduce((best, s) =>
        distanceKm(bus.pos, [s.lat, s.lng]) < distanceKm(bus.pos, [best.lat, best.lng]) ? s : best,
      );
  }

  private etaMinutes(bus: BusSim, station: { lat: number; lng: number }): number {
    const remainingPath = bus.path.length ? bus.path : [[station.lat, station.lng] as LatLng];
    let d = 0;
    let from = bus.pos;
    for (const p of remainingPath) {
      d += distanceKm(from, p);
      from = p;
    }
    const slow = this.nowMs < bus.slowUntilMs ? 0.35 : 1;
    return (d / (SHUTTLE_SPEED_KMH * slow)) * 60 + bus.dwellSec / 60;
  }

  private etaToAffectedStations(bus: BusSim): Partial<Record<StationId, number>> {
    const out: Partial<Record<StationId, number>> = {};
    for (const st of Object.values(this.stations)) {
      if (!st.affected) continue;
      const s = STATION_BY_ID[st.id];
      out[st.id] = Math.max(
        1,
        Math.round((distanceKm(bus.pos, [s.lat, s.lng]) / SHUTTLE_SPEED_KMH) * 60),
      );
    }
    return out;
  }

  private corridorCycleMinutes(c: CorridorSpec): number {
    let d = 0;
    for (let i = 1; i < c.stops.length; i++) {
      const a = STATION_BY_ID[c.stops[i - 1]];
      const b = STATION_BY_ID[c.stops[i]];
      d += distanceKm([a.lat, a.lng], [b.lat, b.lng]);
    }
    return ((2 * d) / SHUTTLE_SPEED_KMH) * 60 + c.stops.length * 2 * (DWELL_SEC / 60);
  }

  private diversionCost(bus: BusSim): DiversionCost {
    if (bus.busClass === 'spare') return 'none';
    if (bus.busClass === 'busy') return 'high';
    if (bus.busClass === 'finishing') return bus.loadPct > 40 ? 'medium' : 'low';
    return 'low';
  }

  private poolReasons(bus: BusSim, trusted: boolean): string[] {
    if (!trusted) return ['⚠ GPS stale: excluded'];
    if (bus.busClass === 'busy') {
      return [`✗ ${bus.loadPct}% full: busy route protected`];
    }
    return this.chosenReasons(bus);
  }

  private chosenReasons(bus: BusSim): string[] {
    switch (bus.busClass) {
      case 'spare':
        return [`✓ ${DEPOT_BY_ID[bus.depot ?? '']?.name ?? 'Depot'} spare: no route impact`];
      case 'finishing':
        return ['✓ Trip ends nearby'];
      case 'light':
        return [`✓ Light route (${bus.loadPct}% full)`];
      default:
        return [];
    }
  }

  private estimateClearMinutes(): number {
    if (!this.plan) return 0;
    let worst = 0;
    for (const c of this.corridors) {
      const buses = this.plan.allocation[c.id]?.length ?? 0;
      const perHour = (buses * SHUTTLE_CAPACITY * 60) / Math.max(this.corridorCycleMinutes(c), 1);
      const minutes = (this.corridorWaiting(c) / Math.max(perHour, 1)) * 60 * 0.45;
      worst = Math.max(worst, minutes);
    }
    return Math.round(Math.min(180, Math.max(20, worst)));
  }

  private sparesRemaining(): Record<string, number> {
    const chosen = new Set(Object.values(this.plan?.allocation ?? {}).flat());
    const out: Record<string, number> = {};
    for (const bus of this.buses) {
      if (bus.busClass !== 'spare' || !bus.depot) continue;
      const name = DEPOT_BY_ID[bus.depot].name;
      out[name] = (out[name] ?? 0) + (chosen.has(bus.id) ? 0 : 1);
    }
    return out;
  }

  // =========================================================================
  // Construction
  // =========================================================================

  private createStation(id: StationId): StationSim {
    return {
      id,
      waiting: 0,
      surgePerMin: 0,
      surgeDecayPerMin: 0,
      baseInflowPerMin: 0,
      destSplit: {},
      status: 'normal',
      affected: false,
      growthPerMin: 0,
      boardRatePerMin: 0,
      boardedSinceSample: 0,
      waitingAtSample: 0,
      gateEntries: 0,
      gateExits: 0,
    };
  }

  private createBus(r: FleetRecord): BusSim {
    const pos: LatLng = [r.lat, r.lng];
    const bus: BusSim = {
      id: r.id,
      busClass: r.class,
      route: r.route,
      depot: r.depot,
      loadPct: r.loadPct,
      pos,
      home: r.depot ? [DEPOT_BY_ID[r.depot].lat, DEPOT_BY_ID[r.depot].lng] : pos,
      heading: 0,
      speedKmh: ROUTE_SPEED_KMH,
      mode: r.route ? 'route' : 'parked',
      path: [],
      routeForward: this.random() > 0.5,
      stopIdx: 0,
      stopForward: true,
      dwellSec: 0,
      onboard: 0,
      lastGpsMs: r.staleGps ? this.nowMs - 3 * 60000 : this.nowMs,
      gpsFrozen: Boolean(r.staleGps),
      delayMin: 0,
      slowUntilMs: 0,
      moved: true,
    };
    if (bus.mode === 'route') bus.path = this.routePath(bus);
    if (r.depot) bus.pos = [r.lat, r.lng];
    return bus;
  }

  /** Remaining waypoints from the bus position to the end of its route in its current direction. */
  private routePath(bus: BusSim): LatLng[] {
    const route = bus.route ? BUS_ROUTE_BY_ID[bus.route] : undefined;
    if (!route) return [];
    const pts = (bus.routeForward ? route.path : [...route.path].reverse()) as LatLng[];
    // Start from the closest waypoint ahead of the bus.
    let nearest = 0;
    let best = Infinity;
    pts.forEach((p, i) => {
      const d = distanceKm(bus.pos, p);
      if (d < best) {
        best = d;
        nearest = i;
      }
    });
    const ahead = pts.slice(Math.min(nearest + 1, pts.length - 1));
    return ahead.length ? ahead : [pts[pts.length - 1]];
  }
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
