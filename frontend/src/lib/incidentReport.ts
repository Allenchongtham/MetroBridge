import type { ControlRoomState } from '@/store/storeTypes';

/** Report for audit: everything in the summary plus the timeline. Marked as simulated. */
export function buildIncidentReport(s: ControlRoomState) {
  return {
    generated_by: 'MetroBridge',
    data_source: 'simulation',
    exported_at: s.simClock.now,
    summary: s.summary,
    metro: s.incident.metro,
    decision: s.incident.decision,
    plan: s.plan && {
      plan_id: s.plan.plan_id,
      status: s.plan.status,
      assignments: s.plan.assignments,
      rejected: s.plan.rejected,
    },
    rebalances: Object.values(s.suggestions).map(
      ({ suggestion_id, from, to, bus_ids, status }) => ({
        suggestion_id,
        from,
        to,
        bus_ids,
        status,
      }),
    ),
    escalations: s.escalations.map(({ escalation_id, rule, level, message }) => ({
      escalation_id,
      rule,
      level,
      message,
    })),
    timeline: [...s.timeline].reverse().map(({ ts, kind, message }) => ({ ts, kind, message })),
  };
}
