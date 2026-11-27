import { PanelRightClose } from 'lucide-react';
import { BusDetail } from '@/components/bus/BusDetail';
import { IdleOverview } from '@/components/incident/IdleOverview';
import { IncidentPanel } from '@/components/incident/IncidentPanel';
import { LiveOperationFooter, LiveOperationPanel } from '@/components/live/LiveOperationPanel';
import { RecoveryPanel } from '@/components/live/RecoveryPanel';
import { PlanActions } from '@/components/plan/PlanActions';
import { IncidentSummary, IncidentSummaryFooter } from '@/components/summary/IncidentSummary';
import { PlanReview } from '@/components/plan/PlanReview';
import { StationDetail } from '@/components/stations/StationDetail';
import { stationName } from '@/data/network/networkData';
import type { StationId } from '@/types/contracts';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectRightPanelMode, type RightPanelMode } from '@/store/selectors';
import { PanelShell } from './PanelShell';

const MODE_TITLES: Record<RightPanelMode, string> = {
  idle: 'Idle overview',
  incident: 'Disruption assessed',
  'plan-review': 'Plan review',
  'plan-edit': 'Edit plan',
  live: 'Live operation',
  recovery: 'Recovery',
  summary: 'Incident summary',
  'station-detail': 'Station detail',
  'bus-detail': 'Bus detail',
};

/** Contextual right panel (brief 7.3). Mode is derived from the incident phase and selection. */
export function RightPanel() {
  const mode = useControlRoomStore(selectRightPanelMode);
  const setRightCollapsed = useControlRoomStore((s) => s.setRightCollapsed);
  const clearSelection = useControlRoomStore((s) => s.clearSelection);
  const plan = useControlRoomStore((s) => s.plan);
  const selected = useControlRoomStore((s) => s.ui.selected);
  const isDetail = mode === 'station-detail' || mode === 'bus-detail';
  const isPlan = (mode === 'plan-review' || mode === 'plan-edit') && plan;

  return (
    <aside
      className="z-20 flex w-[400px] shrink-0 flex-col border-l border-line bg-panel"
      aria-label="Context panel"
    >
      <PanelShell
        breadcrumb={
          <>
            {isDetail ? (
              <button onClick={clearSelection} className="hover:text-pri">
                Dispatch console
              </button>
            ) : (
              <span className="font-medium text-pri">Dispatch console</span>
            )}
            <span>/</span>
            <span className={isDetail ? 'font-medium text-pri' : ''}>
              {mode === 'station-detail' && selected
                ? stationName(selected.id)
                : mode === 'bus-detail' && selected
                  ? selected.id
                  : MODE_TITLES[mode]}
            </span>
            {isPlan && <span className="font-mono text-mut">· {plan.plan_id}</span>}
          </>
        }
        actions={
          <button
            onClick={() => setRightCollapsed(true)}
            className="rounded p-1 text-sec hover:bg-elevated hover:text-pri"
            title="Collapse panel"
            aria-label="Collapse context panel"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        }
        footer={
          isPlan ? (
            <PlanActions plan={plan} />
          ) : mode === 'live' ? (
            <LiveOperationFooter />
          ) : mode === 'summary' ? (
            <IncidentSummaryFooter />
          ) : undefined
        }
      >
        {mode === 'idle' && <IdleOverview />}
        {mode === 'incident' && <IncidentPanel />}
        {isPlan && <PlanReview plan={plan} />}
        {mode === 'live' && <LiveOperationPanel />}
        {mode === 'recovery' && <RecoveryPanel />}
        {mode === 'summary' && <IncidentSummary />}
        {mode === 'station-detail' && selected && (
          <StationDetail stationId={selected.id as StationId} />
        )}
        {mode === 'bus-detail' && selected && <BusDetail busId={selected.id} />}
      </PanelShell>
    </aside>
  );
}
