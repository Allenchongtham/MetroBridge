import { stationName } from '@/data/network/networkData';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { PlanState } from '@/store/storeTypes';
import { BusChoiceList } from './BusChoiceList';
import { CorridorTable } from './CorridorTable';
import { PlanConflictBanner } from './PlanConflictBanner';
import { PlanImpact } from './PlanImpact';
import { RejectedBusList } from './RejectedBusList';

/** Plan review body (brief 7.2): context line, conflict notice, sections A–D. */
export function PlanReview({ plan }: { plan: PlanState }) {
  const metro = useControlRoomStore((s) => s.incident.metro);
  const decision = useControlRoomStore((s) => s.incident.decision);
  const section =
    metro?.from && metro?.to
      ? `${stationName(metro.from)} ↔ ${stationName(metro.to)}`
      : metro?.line;

  return (
    <>
      <div className="rounded-md border border-red-500/30 bg-red-500/[0.07] px-3 py-2 text-xs">
        <span className="font-semibold text-red-400">● DEPLOY</span>
        <span className="text-pri">
          {' '}
          · {metro?.line} {metro?.status} {section}
        </span>
        {decision && (
          <div className="mt-0.5 truncate text-[11px] text-sec">
            {decision.reasons.map((r) => r.replace(/^[✓✗⚠]\s*/, '')).join(' · ')}
          </div>
        )}
      </div>
      <PlanConflictBanner />
      <CorridorTable plan={plan} />
      <BusChoiceList plan={plan} />
      <RejectedBusList plan={plan} />
      <PlanImpact plan={plan} />
    </>
  );
}
