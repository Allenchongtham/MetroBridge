/**
 * Browser-side mock of the backend WebSocket (brief 8.3 / 9). Plays a scenario through
 * MockWorld at a chosen speed, reacts to controller actions (approve, edit, reject,
 * rebalance) and reports per-stage pipeline stats measured from what it actually emits.
 */
import { DEFAULT_SCENARIO_ID, SCENARIOS, isScenarioId } from '@/data/scenarios/scenarioCatalog';
import type { ScenarioId } from '@/data/scenarios/scenarioTypes';
import type { DemoTrigger, Envelope, OutgoingAction } from '@/types/contracts';
import {
  SubscriberSet,
  type DataStream,
  type EnvelopeHandler,
  type StreamStatus,
} from './DataStream';
import { MockWorld } from './mock/MockWorld';
import { PipelineMeter } from './mock/PipelineMeter';

export const SPEED_OPTIONS = [1, 5, 10, 30, 60] as const;
export const DEFAULT_SPEED = 10;
export const DEFAULT_SEED = 2026;

const FAST_TICK_MS = 1000;
const SLOW_TICK_MS = 3000;
/** Simulated seconds per fast-forward step. */
const FAST_FORWARD_STEP_SEC = 5;

export interface MockStreamOptions {
  scenarioId?: ScenarioId;
  speed?: number;
  seed?: number;
  /** Real milliseconds between simulation ticks. */
  tickMs?: number;
  /** Start a timer on connect() (false in tests, which call advance() directly). */
  useTimer?: boolean;
  /** Performance check only: extra synthetic buses sending telemetry every fast tick. */
  loadTestBuses?: number;
}

export class MockStream implements DataStream {
  private subscribers = new SubscriberSet();
  private currentStatus: StreamStatus = 'connecting';
  private timer: ReturnType<typeof setInterval> | null = null;
  private realMs = 0;
  private sinceFastMs = 0;
  private sinceSlowMs = 0;
  private playing = true;
  private simulatedOutage = false;
  private fastForwarding = false;
  private world!: MockWorld;
  private meter!: PipelineMeter;

  private scenarioId: ScenarioId;
  private speed: number;
  private seed: number;
  private readonly tickMs: number;
  private readonly useTimer: boolean;
  private readonly loadTestBuses: number;

  constructor(options: MockStreamOptions = {}) {
    this.scenarioId = options.scenarioId ?? DEFAULT_SCENARIO_ID;
    this.speed = options.speed ?? DEFAULT_SPEED;
    this.seed = options.seed ?? DEFAULT_SEED;
    this.tickMs = options.tickMs ?? 250;
    this.useTimer = options.useTimer ?? true;
    this.loadTestBuses = options.loadTestBuses ?? 0;
    this.buildWorld();
  }

  // ---------------------------------------------------------------------------
  // DataStream
  // ---------------------------------------------------------------------------

  connect(): void {
    if (this.simulatedOutage) {
      this.endOutage();
      return;
    }
    if (this.currentStatus === 'live') return;
    this.setStatus('live');
    this.world.emitSnapshot();
    this.emitLoadTestPool();
    if (this.useTimer && !this.timer) {
      this.timer = setInterval(() => this.advance(this.tickMs), this.tickMs);
    }
  }

  disconnect(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.currentStatus = 'connecting';
  }

  subscribe(handler: EnvelopeHandler): () => void {
    return this.subscribers.add(handler);
  }

  status(): StreamStatus {
    return this.currentStatus;
  }

  send(action: OutgoingAction): void {
    switch (action.action) {
      case 'plan.approve':
        this.world.approvePlan(action.payload.plan_id);
        break;
      case 'plan.edit':
        this.world.editPlan(action.payload.plan_id, action.payload.changes);
        break;
      case 'plan.reject':
        this.world.rejectPlan(action.payload.plan_id);
        break;
      case 'rebalance.respond':
        this.world.respondRebalance(action.payload.suggestion_id, action.payload.accept);
        break;
      case 'incident.close':
        this.world.closeIncident();
        break;
      case 'demo.control':
        this.handleDemoControl(action.payload);
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Simulation clock
  // ---------------------------------------------------------------------------

  /** Advance by `realMs` of wall-clock time. Called by the timer, or directly by tests. */
  advance(realMs: number): void {
    this.realMs += realMs;
    if (!this.playing) return;
    const speed = this.world.awaitingApproval ? 1 : this.speed;
    this.world.step((realMs / 1000) * speed);

    this.sinceFastMs += realMs;
    this.sinceSlowMs += realMs;
    if (this.sinceFastMs >= FAST_TICK_MS) {
      this.sinceFastMs = 0;
      this.world.emitFastTick();
      this.emitLoadTestTelemetry();
      for (const stats of this.meter.flush(this.world.nowIso)) {
        this.emit({ type: 'pipeline-stats', ts: this.world.nowIso, data: stats });
      }
    }
    if (this.sinceSlowMs >= SLOW_TICK_MS) {
      this.sinceSlowMs = 0;
      this.world.emitSlowTick();
    }
  }

  /** Current demo settings (for tests and debugging; the UI keeps its own copy). */
  getDemoState() {
    return {
      scenarioId: this.scenarioId,
      speed: this.speed,
      seed: this.seed,
      playing: this.playing,
      awaitingApproval: this.world.awaitingApproval,
      simTime: this.world.nowIso,
    };
  }

  /** Exposed for tests. */
  getWorld(): MockWorld {
    return this.world;
  }

  // ---------------------------------------------------------------------------
  // Demo controls
  // ---------------------------------------------------------------------------

  private handleDemoControl(
    p: Extract<OutgoingAction, { action: 'demo.control' }>['payload'],
  ): void {
    if (p.speed !== undefined && p.speed > 0) this.speed = p.speed;
    if (p.seed !== undefined) this.seed = p.seed;
    switch (p.action) {
      case 'reset':
        if (isScenarioId(p.scenario)) this.scenarioId = p.scenario;
        this.buildWorld();
        this.playing = true;
        this.emit({ type: 'system', ts: this.world.nowIso, data: { kind: 'connected' } });
        this.world.emitSnapshot();
        this.emitLoadTestPool();
        for (const trigger of SCENARIOS[this.scenarioId].demoStart ?? []) this.runTrigger(trigger);
        break;
      case 'start':
        this.playing = true;
        break;
      case 'pause':
        this.playing = false;
        break;
      case 'trigger':
        if (p.trigger) this.runTrigger(p.trigger);
        break;
    }
  }

  private runTrigger(trigger: DemoTrigger): void {
    const w = this.world;
    switch (trigger) {
      case 'restore_metro':
        if (w.metro.status === 'suspended' || w.metro.status === 'partial') w.restoreMetro();
        break;
      case 'delay_bus':
        w.delayBus('KA-01-F-3388', 6);
        break;
      case 'freeze_bus_gps':
        w.freezeBusGps('KA-01-F-3501');
        break;
      case 'toggle_disconnect':
        if (this.simulatedOutage) this.endOutage();
        else this.startOutage();
        break;
      case 'skip_to_plan':
        this.fastForward(() => w.awaitingApproval || w.planApproved, 60);
        break;
      case 'skip_to_live':
        this.skipToPlanAndApprove();
        // Land with the rebalance suggestion waiting for the controller (quick button "Live + rebalance").
        this.fastForward(() => w.hasFired('bus-delayed') && w.pendingRebalanceId !== undefined, 90);
        break;
      case 'skip_to_summary':
        this.skipToPlanAndApprove();
        this.fastForward(() => w.summaryEmitted, 240, true);
        break;
    }
  }

  private skipToPlanAndApprove(): void {
    const w = this.world;
    this.fastForward(() => w.awaitingApproval || w.planApproved, 60);
    if (w.plan && !w.planApproved) w.approvePlan(w.plan.planId);
  }

  /**
   * Jump ahead in simulated time without streaming every telemetry tick. Discrete events
   * (decisions, plan, assignments, boardings, escalations) still reach the UI; a full snapshot
   * follows so the screen matches the new moment.
   */
  private fastForward(done: () => boolean, maxMinutes: number, autoAcceptRebalance = false): void {
    const w = this.world;
    this.fastForwarding = true;
    const limit = w.nowMs + maxMinutes * 60000;
    let nextTickMs = w.nowMs + 60000;
    while (!done() && w.nowMs < limit) {
      w.step(FAST_FORWARD_STEP_SEC);
      if (autoAcceptRebalance) w.acceptPendingRebalance();
      // One demand tick per simulated minute so charts and history cover the skipped time.
      if (w.nowMs >= nextTickMs) {
        w.emitFastTick();
        nextTickMs += 60000;
      }
    }
    this.fastForwarding = false;
    w.emitSnapshot();
    w.emitFastTick();
    w.emitSlowTick();
  }

  // ---------------------------------------------------------------------------
  // Load test (performance check, brief 13: >= 100 buses at 1 update/s)
  // ---------------------------------------------------------------------------

  private loadTestId(i: number): string {
    return `KA-99-LT-${String(i + 1).padStart(4, '0')}`;
  }

  private emitLoadTestPool(): void {
    for (let i = 0; i < this.loadTestBuses; i++) {
      this.emit({
        type: 'bus-pool',
        ts: this.world.nowIso,
        data: {
          bus_id: this.loadTestId(i),
          class: 'light',
          route: 'LT',
          load_pct: 30,
          eta_min: {},
          diversion_cost: 'low',
          trusted: true,
          last_gps_ts: this.world.nowIso,
          reasons: ['Load test bus'],
        },
      });
    }
  }

  private emitLoadTestTelemetry(): void {
    const t = this.realMs / 1000;
    for (let i = 0; i < this.loadTestBuses; i++) {
      // Each bus circles its own point across the Purple Line area.
      const cx = 12.96 + (i % 10) * 0.006;
      const cy = 77.55 + Math.floor(i / 10) * 0.016;
      const a = t / 20 + i;
      this.emit({
        type: 'bus-telemetry',
        ts: this.world.nowIso,
        data: {
          bus_id: this.loadTestId(i),
          lat: cx + Math.sin(a) * 0.004,
          lng: cy + Math.cos(a) * 0.004,
          heading: ((a * 180) / Math.PI + 90) % 360,
          speed: 22,
        },
      });
    }
  }

  private startOutage(): void {
    this.setStatus('reconnecting', 'Live data paused (simulated outage)');
    this.simulatedOutage = true;
  }

  private endOutage(): void {
    this.simulatedOutage = false;
    this.setStatus('live');
    this.world.emitSnapshot();
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  private buildWorld(): void {
    this.meter = new PipelineMeter(() => this.realMs);
    this.world = new MockWorld({
      scenario: SCENARIOS[this.scenarioId],
      seed: this.seed,
      emit: (msg) => this.emit(msg),
    });
    this.sinceFastMs = 0;
    this.sinceSlowMs = 0;
  }

  private emit(msg: Envelope): void {
    if (!this.fastForwarding) this.meter.record(msg);
    if (this.simulatedOutage && msg.type !== 'system') return;
    this.subscribers.emit(msg);
  }

  private setStatus(next: StreamStatus, message?: string): void {
    this.currentStatus = next;
    const kind = next === 'live' ? 'connected' : next === 'error' ? 'error' : 'reconnecting';
    this.subscribers.emit({ type: 'system', ts: this.world.nowIso, data: { kind, message } });
  }
}
