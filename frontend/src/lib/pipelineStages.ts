/**
 * Condense pipeline stages (brief 9.4). Stage IDs must match the real Condense transform names
 * once the pipeline exists; change them here only.
 */
import type { EnvelopeType } from '@/types/contracts';

export interface PipelineStageDefinition {
  id: string;
  label: string;
  description: string;
  /** Topics this stage consumes (used by the mock meter and the stage inspector). */
  inputs: EnvelopeType[];
  /** Topics this stage produces. */
  outputs: EnvelopeType[];
}

export const PIPELINE_STAGES: PipelineStageDefinition[] = [
  {
    id: 'validate_trust',
    label: 'Validate & trust',
    description: 'Schema checks; drops stale or impossible GPS',
    inputs: ['bus-telemetry', 'station-gate-counts', 'metro-status'],
    outputs: ['bus-telemetry', 'station-gate-counts', 'metro-status'],
  },
  {
    id: 'affected_stations',
    label: 'Affected stations',
    description: 'Maps metro status to stations where people pile up',
    inputs: ['metro-status', 'station-gate-counts'],
    outputs: ['disruption-impact'],
  },
  {
    id: 'demand_windows',
    label: 'Demand windows',
    description: 'Stranded estimate, growth and destination split per station',
    inputs: ['station-gate-counts', 'disruption-impact'],
    outputs: ['station-demand'],
  },
  {
    id: 'deploy_decision',
    label: 'Deploy decision',
    description: 'Deploy / standby / none, with reasons',
    inputs: ['station-demand', 'disruption-impact'],
    outputs: ['deploy-decision'],
  },
  {
    id: 'bus_pool',
    label: 'Bus pool',
    description: 'Diversion cost per bus; protects busy routes',
    inputs: ['bus-telemetry'],
    outputs: ['bus-pool'],
  },
  {
    id: 'corridor_planner',
    label: 'Corridor planner',
    description: 'Turns demand into shuttle corridors',
    inputs: ['station-demand', 'deploy-decision'],
    outputs: ['corridor-demand'],
  },
  {
    id: 'deployment_plan',
    label: 'Deployment plan',
    description: 'Lowest-cost buses per corridor; passenger info',
    inputs: ['corridor-demand', 'bus-pool'],
    outputs: ['deployment-plan', 'bus-assignments', 'passenger-info'],
  },
  {
    id: 'shuttle_tracking',
    label: 'Shuttle tracking',
    description: 'ETAs, delays and boardings for assigned buses',
    inputs: ['bus-telemetry', 'bus-assignments'],
    outputs: ['shuttle-tracking', 'shuttle-boardings'],
  },
  {
    id: 'rebalancer',
    label: 'Rebalancer',
    description: 'Moves buses from clearing corridors to busy ones',
    inputs: ['shuttle-tracking', 'station-demand'],
    outputs: ['rebalance-suggestions'],
  },
  {
    id: 'escalations',
    label: 'Escalations',
    description: 'Crowding, delays and coverage gaps',
    inputs: ['shuttle-tracking', 'station-demand'],
    outputs: ['escalations'],
  },
  {
    id: 'recovery',
    label: 'Recovery',
    description: 'Wind-down after the metro resumes; incident summary',
    inputs: ['metro-status', 'shuttle-tracking'],
    outputs: ['incident-summary'],
  },
];

/** Topics that come from the outside world (simulator) rather than a Condense stage. */
export const SOURCE_TOPICS: EnvelopeType[] = [
  'metro-status',
  'station-gate-counts',
  'bus-telemetry',
];

/** Topics the WebSocket gateway forwards to the UI. */
export const UI_OUTPUT_TOPICS: EnvelopeType[] = [
  'deployment-plan',
  'shuttle-tracking',
  'rebalance-suggestions',
  'escalations',
  'incident-summary',
];

export type StageActivity = 'active' | 'quiet' | 'waiting';

/** active = events in the last window · quiet = has handled events, none right now · waiting = nothing yet. */
export function stageActivity(
  stats:
    | { in_per_s: number; out_per_s: number; sample_in?: unknown[]; sample_out?: unknown[] }
    | undefined,
): StageActivity {
  if (!stats) return 'waiting';
  if (stats.in_per_s > 0 || stats.out_per_s > 0) return 'active';
  if ((stats.sample_in?.length ?? 0) > 0 || (stats.sample_out?.length ?? 0) > 0) return 'quiet';
  return 'waiting';
}

/** Rate label: "0", "0.4", "12". */
export function formatRate(perSecond: number): string {
  if (perSecond === 0) return '0';
  return perSecond < 10 ? perSecond.toFixed(1) : String(Math.round(perSecond));
}
