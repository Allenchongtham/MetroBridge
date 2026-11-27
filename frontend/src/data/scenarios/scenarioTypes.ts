/**
 * Scenario scripts for the browser-side MockStream.
 *
 * A scenario is an ordered list of steps. Each step runs at a simulated minute, measured from
 * the scenario start or from the moment the controller approved the plan. Steps call the
 * MockWorld API (set metro status, publish a decision or plan, delay a bus, ...); the world
 * turns that into contract envelopes and keeps the continuous telemetry flowing.
 */
import type { DemoTrigger, StationId } from '@/types/contracts';
import type { MockWorld } from '@/lib/stream/mock/MockWorld';

export type ScenarioId =
  | 'idle'
  | 'main_disruption'
  | 'short_glitch'
  | 'busy_route_protection'
  | 'stale_bus'
  | 'rebalance'
  | 'recovery';

export interface ScenarioStep {
  /** Short identifier, shown in tests and debug logs. */
  id: string;
  /** Simulated minutes after the anchor. */
  atMin: number;
  /** What `atMin` is measured from. Approval-anchored steps only run once a plan is approved. */
  anchor?: 'start' | 'approval';
  run: (world: MockWorld) => void;
}

export interface CorridorSpec {
  id: string;
  stops: StationId[];
  /** Station gate where the shuttle stop is (passenger info). */
  gate: string;
  /** Share of each stop's waiting crowd that this corridor serves (corridor demand). */
  demandShare: Partial<Record<StationId, number>>;
}

export interface PlanSpec {
  planId: string;
  corridors: CorridorSpec[];
  /** Bus IDs per corridor, in priority order. */
  allocation: Record<string, string[]>;
  /** Buses deliberately not chosen, with reasons (✗ / ⚠ prefixes). */
  rejected: Record<string, string[]>;
}

export interface ScenarioDefinition {
  id: ScenarioId;
  title: string;
  description: string;
  /** Simulation date (IST). */
  date: string;
  /** Simulation start time, "HH:MM:SS" IST. */
  startTime: string;
  steps: ScenarioStep[];
  /** Demo triggers run right after the scenario loads (e.g. jump to the plan). */
  demoStart?: DemoTrigger[];
  /** What the UI opens after loading, to show the point of the scenario. */
  focus?: { kind: 'station' | 'bus'; id: string };
}
