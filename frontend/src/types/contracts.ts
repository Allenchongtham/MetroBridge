/**
 * Live message contracts (brief Section 8).
 *
 * This is the single place to change when the real backend / Condense outputs are finalised.
 * Every incoming envelope is validated with these Zod schemas; invalid messages are dropped.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Shared enums
// ---------------------------------------------------------------------------
export const STATION_IDS = [
  'magadi_road',
  'majestic',
  'cubbon_park',
  'mg_road',
  'indiranagar',
  'baiyappanahalli',
  'kr_puram',
  'whitefield',
] as const;

export const stationIdSchema = z.enum(STATION_IDS);
export type StationId = z.infer<typeof stationIdSchema>;

export const stationStatusSchema = z.enum([
  'normal',
  'building',
  'critical',
  'recovering',
  'cleared',
  'suspended',
]);
export type StationStatus = z.infer<typeof stationStatusSchema>;

export const busClassSchema = z.enum(['spare', 'finishing', 'light', 'busy']);
export type BusClass = z.infer<typeof busClassSchema>;

export const diversionCostSchema = z.enum(['none', 'low', 'medium', 'high']);
export type DiversionCost = z.infer<typeof diversionCostSchema>;

export const assignmentStatusSchema = z.enum([
  'assigned',
  'en_route',
  'serving',
  'returning',
  'released',
]);
export type AssignmentStatus = z.infer<typeof assignmentStatusSchema>;

// ---------------------------------------------------------------------------
// Incoming message payloads (server → UI)
// ---------------------------------------------------------------------------
export const metroStatusSchema = z.object({
  status: z.enum(['normal', 'suspended', 'partial', 'restored']),
  line: z.string(),
  from: stationIdSchema.optional(),
  to: stationIdSchema.optional(),
  est_duration_min: z.tuple([z.number(), z.number()]).optional(),
  cause: z.string().optional(),
});
export type MetroStatus = z.infer<typeof metroStatusSchema>;

export const disruptionImpactSchema = z.object({
  incident_id: z.string(),
  affected: z.array(stationIdSchema),
  severity: z.enum(['low', 'medium', 'high']),
});
export type DisruptionImpact = z.infer<typeof disruptionImpactSchema>;

export const stationDemandSchema = z.object({
  station_id: stationIdSchema,
  waiting_est: z.number().nonnegative(),
  growth_per_min: z.number(),
  dest_split: z.record(z.string(), z.number()),
  status: stationStatusSchema,
  /** Optional extension: estimated wait for a shuttle at this station (minutes). */
  est_wait_min: z.number().nonnegative().optional(),
});
export type StationDemand = z.infer<typeof stationDemandSchema>;

export const stationGateCountsSchema = z.object({
  station_id: stationIdSchema,
  entries: z.number().nonnegative(),
  exits: z.number().nonnegative(),
});
export type StationGateCounts = z.infer<typeof stationGateCountsSchema>;

export const deployDecisionSchema = z.object({
  incident_id: z.string(),
  decision: z.enum(['deploy', 'standby', 'none']),
  reasons: z.array(z.string()),
});
export type DeployDecision = z.infer<typeof deployDecisionSchema>;

export const corridorDemandSchema = z.object({
  corridor_id: z.string(),
  stops: z.array(stationIdSchema).min(2),
  waiting: z.number().nonnegative(),
  buses_needed: z.number().int().nonnegative(),
});
export type CorridorDemand = z.infer<typeof corridorDemandSchema>;

export const busTelemetrySchema = z.object({
  bus_id: z.string(),
  lat: z.number(),
  lng: z.number(),
  heading: z.number(),
  speed: z.number(),
});
export type BusTelemetry = z.infer<typeof busTelemetrySchema>;

export const busPoolSchema = z.object({
  bus_id: z.string(),
  class: busClassSchema,
  route: z.string().optional(),
  load_pct: z.number().optional(),
  depot: z.string().optional(),
  eta_min: z.record(stationIdSchema, z.number()),
  diversion_cost: diversionCostSchema,
  trusted: z.boolean(),
  last_gps_ts: z.string(),
  reasons: z.array(z.string()),
});
export type BusPoolEntry = z.infer<typeof busPoolSchema>;

export const planAssignmentSchema = z.object({
  bus_id: z.string(),
  corridor_id: z.string(),
  eta_min: z.number(),
  reasons: z.array(z.string()),
});
export type PlanAssignment = z.infer<typeof planAssignmentSchema>;

export const deploymentPlanSchema = z.object({
  plan_id: z.string(),
  assignments: z.array(planAssignmentSchema),
  rejected: z.array(z.object({ bus_id: z.string(), reasons: z.array(z.string()) })),
  impact: z.object({
    est_clear_min: z.number(),
    protected_routes: z.array(z.string()),
    spares_remaining: z.record(z.string(), z.number()),
  }),
});
export type DeploymentPlan = z.infer<typeof deploymentPlanSchema>;

export const busAssignmentSchema = z.object({
  bus_id: z.string(),
  corridor_id: z.string(),
  status: assignmentStatusSchema,
});
export type BusAssignment = z.infer<typeof busAssignmentSchema>;

export const shuttleTrackingSchema = z.object({
  bus_id: z.string(),
  corridor_id: z.string(),
  next_station: stationIdSchema,
  eta_min: z.number(),
  delay_min: z.number(),
});
export type ShuttleTracking = z.infer<typeof shuttleTrackingSchema>;

export const shuttleBoardingSchema = z.object({
  bus_id: z.string(),
  station_id: stationIdSchema,
  boarded: z.number().nonnegative(),
});
export type ShuttleBoarding = z.infer<typeof shuttleBoardingSchema>;

export const rebalanceSuggestionSchema = z.object({
  suggestion_id: z.string(),
  from: z.string(),
  to: z.string(),
  bus_ids: z.array(z.string()),
  reason: z.string(),
});
export type RebalanceSuggestion = z.infer<typeof rebalanceSuggestionSchema>;

export const escalationSchema = z.object({
  escalation_id: z.string(),
  rule: z.string(),
  station_id: stationIdSchema.optional(),
  corridor_id: z.string().optional(),
  level: z.enum(['warning', 'critical']),
  message: z.string(),
});
export type Escalation = z.infer<typeof escalationSchema>;

export const passengerInfoSchema = z.object({
  station_id: stationIdSchema,
  lines: z.array(
    z.object({
      corridor_id: z.string(),
      to: z.string(),
      gate: z.string(),
      every_min: z.number(),
      next_min: z.number().optional(),
    }),
  ),
});
export type PassengerInfo = z.infer<typeof passengerInfoSchema>;

export const pipelineStatsSchema = z.object({
  stage: z.string(),
  in_per_s: z.number().nonnegative(),
  out_per_s: z.number().nonnegative(),
  last_event_ts: z.string(),
  sample_in: z.array(z.unknown()).optional(),
  sample_out: z.array(z.unknown()).optional(),
});
export type PipelineStats = z.infer<typeof pipelineStatsSchema>;

export const incidentSummarySchema = z.object({
  incident_id: z.string(),
  start: z.string(),
  end: z.string(),
  peak_stranded: z.number(),
  moved: z.number(),
  avg_wait_min: z.number(),
  time_to_plan_min: z.number(),
  buses_used: z.record(z.string(), z.number()),
  busy_routes_affected: z.number(),
  rebalances: z.number(),
});
export type IncidentSummary = z.infer<typeof incidentSummarySchema>;

export const systemMessageSchema = z.object({
  kind: z.enum(['connected', 'reconnecting', 'error']),
  message: z.string().optional(),
});
export type SystemMessage = z.infer<typeof systemMessageSchema>;

// ---------------------------------------------------------------------------
// Envelope
// ---------------------------------------------------------------------------
const envelope = <T extends string, S extends z.ZodTypeAny>(type: T, data: S) =>
  z.object({ type: z.literal(type), ts: z.string(), data });

export const envelopeSchema = z.discriminatedUnion('type', [
  envelope('metro-status', metroStatusSchema),
  envelope('disruption-impact', disruptionImpactSchema),
  envelope('station-demand', stationDemandSchema),
  envelope('station-gate-counts', stationGateCountsSchema),
  envelope('deploy-decision', deployDecisionSchema),
  envelope('corridor-demand', corridorDemandSchema),
  envelope('bus-telemetry', busTelemetrySchema),
  envelope('bus-pool', busPoolSchema),
  envelope('deployment-plan', deploymentPlanSchema),
  envelope('bus-assignments', busAssignmentSchema),
  envelope('shuttle-tracking', shuttleTrackingSchema),
  envelope('shuttle-boardings', shuttleBoardingSchema),
  envelope('rebalance-suggestions', rebalanceSuggestionSchema),
  envelope('escalations', escalationSchema),
  envelope('passenger-info', passengerInfoSchema),
  envelope('pipeline-stats', pipelineStatsSchema),
  envelope('incident-summary', incidentSummarySchema),
  envelope('system', systemMessageSchema),
]);

export type Envelope = z.infer<typeof envelopeSchema>;
export type EnvelopeType = Envelope['type'];
/** Narrow an envelope union member by its `type`. */
export type EnvelopeOf<T extends EnvelopeType> = Extract<Envelope, { type: T }>;
export type EnvelopeData<T extends EnvelopeType> = EnvelopeOf<T>['data'];

/** Validate an unknown value as an envelope. Returns null (and logs) when invalid. */
export function parseEnvelope(raw: unknown): Envelope | null {
  const result = envelopeSchema.safeParse(raw);
  if (result.success) return result.data;
  console.warn('[contracts] dropped invalid message', result.error.issues.slice(0, 3), raw);
  return null;
}

// ---------------------------------------------------------------------------
// Outgoing actions (UI → server)
// ---------------------------------------------------------------------------
export type DemoTrigger =
  | 'restore_metro'
  | 'delay_bus'
  | 'freeze_bus_gps'
  | 'toggle_disconnect'
  | 'skip_to_plan'
  | 'skip_to_live'
  | 'skip_to_summary';

export type OutgoingAction =
  | { action: 'plan.approve'; payload: { plan_id: string } }
  | {
      action: 'plan.edit';
      payload: { plan_id: string; changes: { bus_id: string; to_corridor: string | null }[] };
    }
  | { action: 'plan.reject'; payload: { plan_id: string; reason: string } }
  | { action: 'rebalance.respond'; payload: { suggestion_id: string; accept: boolean } }
  | { action: 'incident.close'; payload: { incident_id: string } }
  | {
      action: 'demo.control';
      payload: {
        scenario?: string;
        action: 'start' | 'pause' | 'reset' | 'trigger';
        trigger?: DemoTrigger;
        speed?: number;
        seed?: number;
      };
    };

export type ActionName = OutgoingAction['action'];
