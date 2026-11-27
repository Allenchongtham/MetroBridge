/**
 * The single reducer that routes validated envelopes into the store (brief Section 10).
 * Runs inside an Immer draft, so it mutates `state` directly.
 */
import { stationName } from '@/data/network/networkData';
import { formatEstimate, formatTrend } from '@/lib/format';
import type { Envelope, EnvelopeData, StationStatus } from '@/types/contracts';
import { createStationState } from './initialState';
import type { BusState, ControlRoomState, TimelineEvent, Toast } from './storeTypes';

export const TIMELINE_LIMIT = 500;
const TOAST_LIMIT = 3;
const HISTORY_LIMIT = 120;
const HISTORY_STEP_MS = 60_000;

let sequence = 0;
const nextId = (prefix: string) => `${prefix}-${++sequence}`;

export function addTimeline(state: ControlRoomState, event: Omit<TimelineEvent, 'id'>): void {
  state.timeline.unshift({ id: nextId('tl'), ...event });
  if (state.timeline.length > TIMELINE_LIMIT) state.timeline.length = TIMELINE_LIMIT;
}

/** Withdraw toasts about something that has been handled. */
export function removeToastsFor(state: ControlRoomState, ref: string): void {
  state.toasts = state.toasts.filter((t) => t.ref !== ref);
}

export function addToast(state: ControlRoomState, toast: Omit<Toast, 'id'>): void {
  state.toasts.unshift({ id: nextId('toast'), ...toast });
  if (state.toasts.length > TOAST_LIMIT) state.toasts.length = TOAST_LIMIT;
}

function ensureBus(state: ControlRoomState, id: string): BusState {
  state.buses[id] ??= {
    id,
    etaByStation: {},
    trusted: true,
    poolReasons: [],
    delayMin: 0,
    boardedTotal: 0,
  };
  return state.buses[id];
}

const isIncidentActive = (state: ControlRoomState) =>
  state.incident.phase !== 'normal' && state.incident.phase !== 'resolved';

/**
 * Apply a batch of envelopes. History gets a point each time the sim clock crosses a step inside
 * the batch (a large batch, e.g. after a fast-forward, can span many simulated minutes).
 */
export function applyEnvelopes(state: ControlRoomState, envelopes: Envelope[]): void {
  for (const env of envelopes) {
    const before = state.simClock.now;
    applyEnvelope(state, env);
    if (state.simClock.now !== before && historyStepDue(state)) recordTotalHistory(state);
  }
  recordTotalHistory(state);
}

function historyStepDue(state: ControlRoomState): boolean {
  const last = state.totalHistory[state.totalHistory.length - 1];
  return !last || Date.parse(state.simClock.now!) - Date.parse(last.ts) >= HISTORY_STEP_MS;
}

export function applyEnvelope(state: ControlRoomState, env: Envelope): void {
  if (env.type !== 'system') {
    if (!state.simClock.now || env.ts > state.simClock.now) state.simClock.now = env.ts;
  }
  switch (env.type) {
    case 'system':
      return onSystem(state, env.data);
    case 'metro-status':
      return onMetroStatus(state, env.data, env.ts);
    case 'disruption-impact':
      state.incident.id = env.data.incident_id;
      state.incident.affected = env.data.affected;
      state.incident.severity = env.data.severity;
      addTimeline(state, {
        ts: env.ts,
        kind: 'demand',
        tone: env.data.severity === 'high' ? 'critical' : 'warning',
        message: `${env.data.affected.length} stations affected (${env.data.severity} severity)`,
      });
      return;
    case 'station-demand':
      return onStationDemand(state, env.data, env.ts);
    case 'station-gate-counts': {
      const st = (state.stations[env.data.station_id] ??= createStationState(env.data.station_id));
      st.gateEntries = env.data.entries;
      st.gateExits = env.data.exits;
      return;
    }
    case 'deploy-decision':
      return onDeployDecision(state, env.data, env.ts);
    case 'corridor-demand':
      state.corridors[env.data.corridor_id] = {
        id: env.data.corridor_id,
        stops: env.data.stops,
        waiting: env.data.waiting,
        busesNeeded: env.data.buses_needed,
      };
      return;
    case 'bus-telemetry': {
      const bus = ensureBus(state, env.data.bus_id);
      bus.lat = env.data.lat;
      bus.lng = env.data.lng;
      bus.heading = env.data.heading;
      bus.speedKmh = env.data.speed;
      bus.telemetryAt = env.ts;
      return;
    }
    case 'bus-pool': {
      const d = env.data;
      const bus = ensureBus(state, d.bus_id);
      bus.busClass = d.class;
      bus.route = d.route;
      bus.depot = d.depot;
      bus.loadPct = d.load_pct;
      bus.etaByStation = d.eta_min;
      bus.diversionCost = d.diversion_cost;
      bus.trusted = d.trusted;
      bus.lastGpsTs = d.last_gps_ts;
      bus.poolReasons = d.reasons;
      return;
    }
    case 'deployment-plan':
      return onDeploymentPlan(state, env.data, env.ts);
    case 'bus-assignments':
      return onBusAssignment(state, env.data, env.ts);
    case 'shuttle-tracking': {
      const bus = ensureBus(state, env.data.bus_id);
      bus.corridorId = env.data.corridor_id;
      bus.nextStation = env.data.next_station;
      bus.etaMin = env.data.eta_min;
      bus.delayMin = env.data.delay_min;
      return;
    }
    case 'shuttle-boardings': {
      const bus = ensureBus(state, env.data.bus_id);
      bus.boardedTotal += env.data.boarded;
      state.stations[env.data.station_id].boardedTotal += env.data.boarded;
      state.movedTotal += env.data.boarded;
      return;
    }
    case 'rebalance-suggestions':
      return onRebalanceSuggestion(state, env.data, env.ts);
    case 'escalations':
      return onEscalation(state, env.data, env.ts);
    case 'passenger-info':
      state.passengerInfo[env.data.station_id] = env.data;
      return;
    case 'pipeline-stats':
      state.pipeline[env.data.stage] = { ...env.data, receivedAt: env.ts };
      return;
    case 'incident-summary':
      state.summary = env.data;
      state.incident.phase = 'resolved';
      // Buses were used, so the plan ran (a browser that joined late never saw the approval).
      if (state.plan && state.plan.status !== 'rejected' && Object.values(env.data.buses_used).some((n) => n > 0))
        state.plan.status = 'approved';
      // Suggestions still open when the incident ends are moot.
      for (const sg of Object.values(state.suggestions)) {
        if (sg.status === 'pending') {
          sg.status = 'dismissed';
          removeToastsFor(state, sg.suggestion_id);
        }
      }
      addTimeline(state, {
        ts: env.ts,
        kind: 'metro',
        tone: 'success',
        message: `Incident ${env.data.incident_id} resolved: ${formatEstimate(env.data.moved)} moved, ${env.data.busy_routes_affected} busy routes affected`,
      });
      addToast(state, {
        tone: 'success',
        title: 'Incident resolved',
        description: `${formatEstimate(env.data.moved)} people moved with ${env.data.busy_routes_affected} busy routes affected.`,
      });
      return;
  }
}

// ---------------------------------------------------------------------------

function onSystem(state: ControlRoomState, data: EnvelopeData<'system'>) {
  const previous = state.connection;
  state.connection = data.kind === 'connected' ? 'live' : data.kind;
  state.connectionMessage = data.message;
  if (previous === 'reconnecting' && state.connection === 'live') {
    addToast(state, {
      tone: 'success',
      title: 'Stream reconnected',
      description: 'Live feed resumed.',
    });
  }
}

function onMetroStatus(state: ControlRoomState, m: EnvelopeData<'metro-status'>, ts: string) {
  state.incident.metro = m;
  const section = m.from && m.to ? `${stationName(m.from)} ↔ ${stationName(m.to)}` : m.line;
  if (m.status === 'suspended' || m.status === 'partial') {
    if (!isIncidentActive(state)) {
      state.incident.phase = 'assessing';
      state.incident.startedAt = ts;
      state.incident.decision = undefined;
      state.summary = undefined;
      const verb = m.status === 'suspended' ? 'suspended' : 'partially running';
      addTimeline(state, {
        ts,
        kind: 'metro',
        tone: m.status === 'suspended' ? 'critical' : 'warning',
        message: `${m.line} ${verb}: ${section}${m.cause ? ` (${m.cause})` : ''}`,
      });
      addToast(state, {
        tone: m.status === 'suspended' ? 'critical' : 'warning',
        title: `Disruption detected · ${m.line}`,
        description: `${section}${m.est_duration_min ? ` · est. ${m.est_duration_min[0]}–${m.est_duration_min[1]} min` : ''}`,
      });
    }
  } else if (m.status === 'restored') {
    if (isIncidentActive(state) && state.incident.phase !== 'recovery') {
      state.incident.phase = 'recovery';
      state.incident.restoredAt = ts;
      addTimeline(state, {
        ts,
        kind: 'metro',
        tone: 'success',
        message: `${m.line} service restored: recovery mode`,
      });
      addToast(state, {
        tone: 'success',
        title: 'Metro restored',
        description: 'Recovery mode: shuttles finish trips and return.',
      });
    }
  } else if (m.status === 'normal' && !state.summary && state.incident.phase !== 'normal') {
    // A fresh "normal" with no summary means the incident was closed elsewhere.
    state.incident = { phase: 'normal', affected: [], metro: m };
  }
}

const STATUS_TONE: Partial<Record<StationStatus, TimelineEvent['tone']>> = {
  critical: 'critical',
  building: 'warning',
  recovering: 'info',
  cleared: 'success',
};

function onStationDemand(state: ControlRoomState, d: EnvelopeData<'station-demand'>, ts: string) {
  const st = (state.stations[d.station_id] ??= createStationState(d.station_id));
  const previous = st.status;
  st.waiting = d.waiting_est;
  st.growthPerMin = d.growth_per_min;
  st.destSplit = d.dest_split;
  st.status = d.status;
  st.estWaitMin = d.est_wait_min;
  st.updatedAt = ts;

  const last = st.history[st.history.length - 1];
  if (!last || Date.parse(ts) - Date.parse(last.ts) >= HISTORY_STEP_MS) {
    st.history.push({ ts, waiting: d.waiting_est });
    if (st.history.length > HISTORY_LIMIT) st.history.shift();
  } else {
    last.waiting = d.waiting_est;
  }

  if (previous !== d.status && isIncidentActive(state) && STATUS_TONE[d.status]) {
    const name = stationName(d.station_id);
    const label =
      d.status === 'cleared'
        ? `${name} cleared`
        : `${name} ${d.status}: ${formatEstimate(d.waiting_est)} waiting (${formatTrend(d.growth_per_min)})`;
    addTimeline(state, {
      ts,
      kind: 'demand',
      tone: STATUS_TONE[d.status]!,
      message: label,
      target: { kind: 'station', id: d.station_id },
    });
  }
}

function onDeployDecision(state: ControlRoomState, d: EnvelopeData<'deploy-decision'>, ts: string) {
  state.incident.decision = d;
  state.incident.id ??= d.incident_id;
  if (d.decision === 'deploy' && state.incident.phase === 'assessing')
    state.incident.phase = 'deploying';
  if (d.decision !== 'deploy' && state.incident.phase === 'deploying')
    state.incident.phase = 'assessing';
  const label = { deploy: 'DEPLOY', standby: 'STANDBY', none: "DON'T DEPLOY" }[d.decision];
  addTimeline(state, {
    ts,
    kind: 'decision',
    tone: d.decision === 'deploy' ? 'critical' : 'neutral',
    message: `${label}: ${d.reasons.map((r) => r.replace(/^[✓✗⚠]\s*/, '')).join('; ')}`,
  });
  if (d.decision === 'none') {
    addToast(state, {
      tone: 'info',
      title: 'No buses needed',
      description: d.reasons[0]?.replace(/^✓\s*/, ''),
    });
  }
}

const assignmentKey = (p: { assignments: { bus_id: string; corridor_id: string }[] }) =>
  new Map(p.assignments.map((a) => [a.bus_id, a.corridor_id]));

function onDeploymentPlan(state: ControlRoomState, p: EnvelopeData<'deployment-plan'>, ts: string) {
  const current = state.plan;
  const corridorCount = new Set(p.assignments.map((a) => a.corridor_id)).size;

  if (!current || current.plan_id !== p.plan_id) {
    state.plan = { ...p, status: 'proposed', edits: {}, awaitingRecalc: false, receivedAt: ts };
    if (state.incident.phase === 'assessing') state.incident.phase = 'deploying';
    addTimeline(state, {
      ts,
      kind: 'plan',
      tone: 'info',
      message: `Plan ${p.plan_id} ready: ${corridorCount} corridors, ${p.assignments.length} buses recommended`,
    });
    addToast(state, {
      tone: 'info',
      title: `Recommended plan ${p.plan_id} ready`,
      description: `${corridorCount} corridors · ${p.assignments.length} buses · review and approve`,
    });
    return;
  }

  if (current.status === 'approved') return;

  if (current.awaitingRecalc) {
    state.plan = { ...p, status: 'proposed', edits: {}, awaitingRecalc: false, receivedAt: ts };
    addTimeline(state, {
      ts,
      kind: 'plan',
      tone: 'info',
      message: `Plan ${p.plan_id} recalculated after edits`,
    });
    return;
  }

  const before = assignmentKey(current);
  const after = assignmentKey(p);
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (id) => before.get(id) !== after.get(id),
  );
  state.plan = {
    ...p,
    status: current.status,
    edits: current.edits,
    awaitingRecalc: false,
    receivedAt: ts,
    conflict: changed.length ? { changedBusIds: changed, at: ts } : current.conflict,
  };
  if (changed.length) {
    addTimeline(state, {
      ts,
      kind: 'plan',
      tone: 'warning',
      message: `Plan ${p.plan_id} changed before approval (${changed.join(', ')})`,
    });
    addToast(state, {
      tone: 'warning',
      title: 'Plan changed before approval',
      description: `${changed.length} bus${changed.length > 1 ? 'es' : ''} updated. Review before approving.`,
    });
  }
}

function onBusAssignment(state: ControlRoomState, a: EnvelopeData<'bus-assignments'>, ts: string) {
  const bus = ensureBus(state, a.bus_id);
  const previous = bus.assignmentStatus;
  bus.corridorId = a.status === 'released' ? undefined : a.corridor_id;
  bus.assignmentStatus = a.status === 'released' ? undefined : a.status;
  if (a.status === 'released') {
    bus.nextStation = undefined;
    bus.etaMin = undefined;
    bus.delayMin = 0;
  }

  const plan = state.plan;
  if (
    plan &&
    // any live status counts: a browser that joins late only gets each bus's latest state
    a.status !== 'released' &&
    plan.status !== 'approved' &&
    plan.assignments.some((x) => x.bus_id === a.bus_id)
  ) {
    plan.status = 'approved';
    plan.conflict = undefined;
    plan.edits = {};
    if (state.incident.phase === 'deploying' || state.incident.phase === 'assessing') {
      state.incident.phase = 'live';
    }
    addToast(state, {
      tone: 'success',
      title: `Plan ${plan.plan_id} approved`,
      description: `${plan.assignments.length} shuttle buses dispatched · passenger info published`,
    });
  }

  if (a.status === 'serving' && previous !== 'serving' && bus.nextStation) {
    addTimeline(state, {
      ts,
      kind: 'bus',
      tone: 'success',
      message: `${a.bus_id} arrived at ${stationName(bus.nextStation)} (${a.corridor_id})`,
      target: { kind: 'bus', id: a.bus_id },
    });
  }
}

function onRebalanceSuggestion(
  state: ControlRoomState,
  s: EnvelopeData<'rebalance-suggestions'>,
  ts: string,
) {
  if (state.suggestions[s.suggestion_id]) return;
  state.suggestions[s.suggestion_id] = { ...s, status: 'pending', receivedAt: ts };
  addTimeline(state, {
    ts,
    kind: 'rebalance',
    tone: 'info',
    message: `Suggestion: move ${s.bus_ids.length} buses ${s.from} → ${s.to}`,
  });
  addToast(state, {
    tone: 'info',
    title: 'Rebalance suggestion',
    description: s.reason,
    ref: s.suggestion_id,
  });
}

function onEscalation(state: ControlRoomState, e: EnvelopeData<'escalations'>, ts: string) {
  if (state.escalations.some((x) => x.escalation_id === e.escalation_id)) return;
  state.escalations.unshift({ ...e, receivedAt: ts, acknowledged: false });
  const busId = e.message.match(/KA-\d{2}-[A-Z]-\d{4}/)?.[0];
  const target = e.station_id
    ? ({ kind: 'station', id: e.station_id } as const)
    : busId
      ? ({ kind: 'bus', id: busId } as const)
      : undefined;
  addTimeline(state, { ts, kind: 'alert', tone: e.level, message: e.message, target });
  addToast(state, {
    tone: e.level,
    title: e.level === 'critical' ? 'Critical escalation' : 'Alert',
    description: e.message,
    target,
  });
}

function recordTotalHistory(state: ControlRoomState) {
  const now = state.simClock.now;
  if (!now || !isIncidentActive(state)) return;
  const total = Object.values(state.stations).reduce((a, s) => a + s.waiting, 0);
  const last = state.totalHistory[state.totalHistory.length - 1];
  if (!last || Date.parse(now) - Date.parse(last.ts) >= HISTORY_STEP_MS) {
    state.totalHistory.push({ ts: now, waiting: total });
    if (state.totalHistory.length > 240) state.totalHistory.shift();
  } else {
    last.waiting = total;
  }
}
