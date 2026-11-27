import { formatMinutes } from '@/lib/format';
import type { PlanState } from '@/store/storeTypes';

/** Section D: what approving this plan means. */
export function PlanImpact({ plan }: { plan: PlanState }) {
  const { impact } = plan;
  const spares = Object.entries(impact.spares_remaining)
    .map(([depot, n]) => `${n} ${depot.replace(/^Depot\s+/, '')}`)
    .join(', ');
  const hasEdits = Object.keys(plan.edits).length > 0;
  return (
    <section className="space-y-1 rounded-md border border-blue-500/30 bg-blue-500/[0.07] p-3 text-xs">
      <div className="font-semibold text-blue-300">D. Impact preview</div>
      <div className="text-pri">
        • Queues expected under control in ~{formatMinutes(impact.est_clear_min)}
      </div>
      <div className="text-sec">
        • Busy routes untouched: {impact.protected_routes.join(', ') || 'none'} (0 riders stranded)
      </div>
      <div className="text-sec">• Depot spares remaining: {spares || '—'}</div>
      {plan.awaitingRecalc && (
        <div className="text-amber-400">• Recalculating with your edits…</div>
      )}
      {hasEdits && !plan.awaitingRecalc && (
        <div className="text-amber-400">• Numbers update when you finish editing</div>
      )}
    </section>
  );
}
