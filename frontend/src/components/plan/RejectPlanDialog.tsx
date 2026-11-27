import { useEffect, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { useControlRoomStore } from '@/store/controlRoomStore';

/** Asks for a short audit reason before rejecting the recommended plan. */
export function RejectPlanDialog() {
  const open = useControlRoomStore((s) => s.ui.rejectDialogOpen);
  const planId = useControlRoomStore((s) => s.plan?.plan_id);
  const { setRejectDialogOpen, rejectPlan } = useControlRoomStore.getState();
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  return (
    <Modal
      open={open}
      size="sm"
      title={`Reject plan ${planId ?? ''}`}
      onClose={() => setRejectDialogOpen(false)}
    >
      <form
        className="space-y-3 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          rejectPlan(reason);
        }}
      >
        <p className="text-xs text-sec">
          Give a short reason for the audit log (e.g. waiting for metro update, manual depot
          dispatch). Condense will prepare a revised plan.
        </p>
        <input
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for rejecting the plan…"
          className="w-full rounded-md border border-line bg-base px-3 py-2 text-sm text-pri focus:border-red-500 focus:outline-none"
        />
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setRejectDialogOpen(false)}
            className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-sec hover:text-pri"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-md border border-red-500/50 bg-red-500/20 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/30"
          >
            Confirm reject
          </button>
        </div>
      </form>
    </Modal>
  );
}
