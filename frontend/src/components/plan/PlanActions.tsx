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
        className="btn-approve flex h-10 w-full items-center justify-center gap-2"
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
          <kbd className="ml-1 rounded-[3px] border border-white/25 bg-black/20 px-1.5 font-mono text-[10px]">
            A
          </kbd>
        )}
      </button>
      <div className="grid grid-cols-2 gap-2">
        {editing ? (
          <>
            <button
              onClick={finishEditingPlan}
              className="h-9 rounded-[5px] border border-blue-500/60 bg-blue-500/[0.07] text-xs font-medium text-blue-400"
            >
              Done editing{editCount ? ` (${editCount})` : ''}{' '}
              <kbd className="ml-1 text-[10px]">E</kbd>
            </button>
            <button onClick={cancelEditingPlan} className="btn-matte h-9 text-sec hover:text-pri">
              Cancel edits <kbd className="ml-1 text-[10px]">Esc</kbd>
            </button>
          </>
        ) : (
          <>
            <button
              onClick={startEditingPlan}
              disabled={blocked}
              className={clsx('btn-matte h-9 disabled:opacity-50')}
            >
              Edit plan <kbd className="ml-1 text-[10px]">E</kbd>
            </button>
            <button
              onClick={() => setRejectDialogOpen(true)}
              disabled={approving}
              className="btn-matte h-9 text-red-400 disabled:opacity-50"
            >
              Reject plan
            </button>
          </>
        )}
      </div>
    </div>
  );
}
