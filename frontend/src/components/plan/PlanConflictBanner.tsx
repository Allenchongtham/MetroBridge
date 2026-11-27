import { TriangleAlert, X } from 'lucide-react';
import { useControlRoomStore } from '@/store/controlRoomStore';

/** Shown when the recommended plan changed while the controller was reviewing it (brief 7.5). */
export function PlanConflictBanner() {
  const conflict = useControlRoomStore((s) => s.plan?.conflict);
  const dismiss = useControlRoomStore((s) => s.dismissPlanConflict);
  if (!conflict) return null;
  const n = conflict.changedBusIds.length;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/[0.07] p-2.5 text-xs text-amber-300"
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">Plan changed before approval</div>
        <div className="text-pri">
          {n} bus{n > 1 ? 'es' : ''} updated:{' '}
          <span className="font-mono">{conflict.changedBusIds.join(', ')}</span>. Changed rows are
          highlighted below.
        </div>
      </div>
      <button
        onClick={dismiss}
        className="text-amber-300 hover:text-pri"
        aria-label="Dismiss plan change notice"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
