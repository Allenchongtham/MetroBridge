/**
 * Derived data (brief 10: KPIs are derived, not stored). Selectors return primitives or
 * stable references so components re-render only when their inputs change.
 */
import { PROTECTED_ROUTES, STATIONS, stationIndex } from '@/data/network/networkData';
import type { StationId } from '@/types/contracts';
import type { BusState, ControlRoomState, IncidentPhase } from './storeTypes';

export type RightPanelMode =
  | 'idle'
  | 'incident'
  | 'plan-review'
  | 'plan-edit'
  | 'live'
  | 'recovery'
  | 'summary'
  | 'station-detail'
  | 'bus-detail';

export function selectPrimaryPanel(s: ControlRoomState): RightPanelMode {
  const { phase } = s.incident;
  const plan = s.plan;
  switch (phase) {
    case 'normal':
      return 'idle';
    case 'assessing':
      return 'incident';
    case 'deploying':
      if (!plan || plan.status === 'rejected') return 'incident';
      return plan.status === 'editing' ? 'plan-edit' : 'plan-review';
    case 'live':
      return 'live';
    case 'recovery':
      return s.summary ? 'summary' : 'recovery';
    case 'resolved':
      return s.summary ? 'summary' : 'idle';
  }
}

export function selectRightPanelMode(s: ControlRoomState): RightPanelMode {
  if (s.ui.selected?.kind === 'station') return 'station-detail';
  if (s.ui.selected?.kind === 'bus') return 'bus-detail';
  return selectPrimaryPanel(s);
}

const ACTIVE_STATUSES = new Set(['building', 'critical', 'suspended', 'recovering']);

export interface Kpis {
  stranded: number;
  strandedTrend: number;
  stationsAffected: number;
  stationsTotal: number;
  busesDeployed: number;
  busesEnRoute: number;
  busesServing: number;
  busesRecommended: number;
  avgWaitMin?: number;
  peopleMoved: number;
  protectedRoutes: number;
  protectedBusesTaken: number;
  phase: IncidentPhase;
  planStatus?: string;
}

export function selectKpis(s: ControlRoomState): Kpis {
  let stranded = 0;
  let trend = 0;
  let affected = 0;
  let waitWeighted = 0;
  for (const st of Object.values(s.stations)) {
    stranded += st.waiting;
    trend += st.growthPerMin;
    if (ACTIVE_STATUSES.has(st.status)) affected += 1;
    if (st.estWaitMin !== undefined) waitWeighted += st.estWaitMin * st.waiting;
  }
  let deployed = 0;
  let enRoute = 0;
  let serving = 0;
  let protectedTaken = 0;
  for (const b of Object.values(s.buses)) {
    if (!b.corridorId || !b.assignmentStatus) continue;
    deployed += 1;
    if (b.assignmentStatus === 'serving') serving += 1;
    else if (b.assignmentStatus === 'en_route' || b.assignmentStatus === 'assigned') enRoute += 1;
    if (b.busClass === 'busy') protectedTaken += 1;
  }
  return {
    stranded,
    strandedTrend: trend,
    stationsAffected: affected,
    stationsTotal: STATIONS.length,
    busesDeployed: deployed,
    busesEnRoute: enRoute,
    busesServing: serving,
    busesRecommended: s.plan?.assignments.length ?? 0,
    avgWaitMin: stranded > 0 ? Math.round(waitWeighted / stranded) : undefined,
    peopleMoved: s.movedTotal,
    protectedRoutes: s.plan?.impact.protected_routes.length ?? PROTECTED_ROUTES.length,
    protectedBusesTaken: protectedTaken,
    phase: s.incident.phase,
    planStatus: s.plan?.status,
  };
}

/** Stations between the suspended section's ends (inclusive). */
export function selectSuspendedStationIds(s: ControlRoomState): StationId[] {
  const m = s.incident.metro;
  if (!m || !m.from || !m.to || (m.status !== 'suspended' && m.status !== 'partial')) return [];
  const a = stationIndex(m.from);
  const b = stationIndex(m.to);
  const [lo, hi] = a < b ? [a, b] : [b, a];
  return STATIONS.slice(lo, hi + 1).map((st) => st.id);
}

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  building: 1,
  recovering: 2,
  suspended: 3,
  cleared: 4,
  normal: 5,
};

export function sortStationIds(s: ControlRoomState): StationId[] {
  const ids = STATIONS.map((st) => st.id);
  if (s.ui.stationSort === 'line') return ids;
  return [...ids].sort((a, b) => {
    const sa = s.stations[a];
    const sb = s.stations[b];
    return (
      (SEVERITY_ORDER[sa.status] ?? 9) - (SEVERITY_ORDER[sb.status] ?? 9) || sb.waiting - sa.waiting
    );
  });
}

/** Buses assigned (or recommended, during review) to a corridor. */
export function busesForCorridor(s: ControlRoomState, corridorId: string): BusState[] {
  return Object.values(s.buses).filter((b) => b.corridorId === corridorId);
}

/** Effective plan allocation, including uncommitted edits. */
export function selectEffectivePlanAllocation(s: ControlRoomState): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const plan = s.plan;
  if (!plan) return out;
  for (const a of plan.assignments) out.set(a.bus_id, a.corridor_id);
  for (const r of plan.rejected) out.set(r.bus_id, null);
  for (const [busId, corridor] of Object.entries(plan.edits)) out.set(busId, corridor);
  return out;
}

/** A bus is stale if the pool says so, or its GPS is over a minute old on the sim clock. */
export function isBusStale(bus: BusState, nowTs?: string): boolean {
  if (!bus.trusted) return true;
  if (!bus.lastGpsTs || !nowTs) return false;
  return Date.parse(nowTs) - Date.parse(bus.lastGpsTs) > 90_000;
}

export function pendingSuggestion(s: ControlRoomState) {
  return Object.values(s.suggestions).find((x) => x.status === 'pending');
}

export interface CorridorStats {
  id: string;
  stops: string[];
  waiting: number;
  trend: number;
  boarded: number;
  total: number;
  serving: number;
  enRoute: number;
  returning: number;
  nextEta?: number;
  delayed: { busId: string; delayMin: number }[];
}

/** Per-corridor live figures, derived from buses and station demand. */
export function selectCorridorStats(
  s: Pick<ControlRoomState, 'corridors' | 'buses' | 'stations'>,
): CorridorStats[] {
  return Object.values(s.corridors).map((c) => {
    const buses = Object.values(s.buses).filter(
      (b) => b.corridorId === c.id && b.assignmentStatus && b.assignmentStatus !== 'released',
    );
    const etas = buses
      .filter((b) => b.assignmentStatus !== 'returning' && b.etaMin !== undefined)
      .map((b) => b.etaMin!);
    return {
      id: c.id,
      stops: c.stops,
      waiting: c.stops.reduce((n, id) => n + (s.stations[id]?.waiting ?? 0), 0),
      trend: c.stops.reduce((n, id) => n + (s.stations[id]?.growthPerMin ?? 0), 0),
      boarded: buses.reduce((n, b) => n + b.boardedTotal, 0),
      total: buses.length,
      serving: buses.filter((b) => b.assignmentStatus === 'serving').length,
      enRoute: buses.filter(
        (b) => b.assignmentStatus === 'en_route' || b.assignmentStatus === 'assigned',
      ).length,
      returning: buses.filter((b) => b.assignmentStatus === 'returning').length,
      nextEta: etas.length ? Math.min(...etas) : undefined,
      delayed: buses
        .filter((b) => b.delayMin > 0)
        .map((b) => ({ busId: b.id, delayMin: b.delayMin })),
    };
  });
}
