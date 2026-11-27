import clsx from 'clsx';
import { CircleCheck, LoaderCircle } from 'lucide-react';
import { groupPlanByCorridor } from '@/lib/corridors';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { PlanState } from '@/store/storeTypes';

/** Sticky footer: Approve · Edit / Done · Reject (brief 7.2). */
export function PlanActions({ plan }: { plan: PlanState }) {
  const {
    approvePlan,
    startEditingPlan,
    finishEditingPlan,
    cancelEditingPlan,
    setRejectDialogOpen,
  } = useControlRoomStore.getState();
  const editing = plan.status === 'editing';
  const approving = plan.status === 'approving';
  const busCount = groupPlanByCorridor(plan).groups.reduce((n, g) => n + g.busIds.length, 0);
  const editCount = Object.keys(plan.edits).length;
  const blocked = approving || plan.awaitingRecalc || busCount === 0;

  const approve = () => {
    if (editing) finishEditingPlan();
    approvePlan();
  };

  return (
    <div className="space-y-2">
      <button
        onClick={approve}
        disabled={blocked}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-emerald-600 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {approving || plan.awaitingRecalc ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <CircleCheck className="h-4 w-4" />
        )}
        <span>
          {approving
            ? 'Approving…'
            : plan.awaitingRecalc
              ? 'Recalculating…'
              : `Approve plan (${busCount} buses)`}
        </span>
        {!blocked && (
          <kbd className="ml-1 rounded bg-emerald-700/80 px-1.5 py-0.5 text-[11px]">A</kbd>
        )}
      </button>
      <div className="grid grid-cols-2 gap-2">
        {editing ? (
          <>
            <button
              onClick={finishEditingPlan}
              className="h-9 rounded-md border border-cyan-400 bg-cyan-500/10 text-xs font-medium text-cyan-400"
            >
              Done editing{editCount ? ` (${editCount})` : ''}{' '}
              <kbd className="ml-1 text-[10px]">E</kbd>
            </button>
            <button
              onClick={cancelEditingPlan}
              className="h-9 rounded-md border border-line text-xs font-medium text-sec hover:text-pri"
            >
              Cancel edits <kbd className="ml-1 text-[10px]">Esc</kbd>
            </button>
          </>
        ) : (
          <>
            <button
              onClick={startEditingPlan}
              disabled={blocked}
              className={clsx(
                'h-9 rounded-md border border-line text-xs font-medium text-pri hover:bg-elevated disabled:opacity-50',
              )}
            >
              Edit plan <kbd className="ml-1 text-[10px]">E</kbd>
            </button>
            <button
              onClick={() => setRejectDialogOpen(true)}
              disabled={approving}
              className="h-9 rounded-md border border-red-500/40 text-xs font-medium text-red-400 hover:bg-red-500/10 disabled:opacity-50"
            >
              Reject plan
            </button>
          </>
        )}
      </div>
    </div>
  );
}
