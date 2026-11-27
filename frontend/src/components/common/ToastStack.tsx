import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { Toast } from '@/store/storeTypes';

const TONE = {
  info: 'border-cyan-500/50 text-cyan-300',
  success: 'border-emerald-500/50 text-emerald-300',
  warning: 'border-amber-500/50 text-amber-300',
  critical: 'border-red-500/50 text-red-300',
} as const;

const AUTO_DISMISS_MS = 6500;

function ToastCard({ toast }: { toast: Toast }) {
  const dismiss = useControlRoomStore((s) => s.dismissToast);
  const selectBus = useControlRoomStore((s) => s.selectBus);
  const selectStation = useControlRoomStore((s) => s.selectStation);

  useEffect(() => {
    const t = setTimeout(() => dismiss(toast.id), AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [toast.id, dismiss]);

  const open = () => {
    if (toast.target?.kind === 'bus') selectBus(toast.target.id);
    if (toast.target?.kind === 'station') selectStation(toast.target.id);
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.2 }}
      className={clsx(
        'card-elevated pointer-events-auto rounded-lg border p-3 shadow-xl backdrop-blur',
        TONE[toast.tone],
        toast.target && 'cursor-pointer',
      )}
      onClick={toast.target ? open : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-semibold">{toast.title}</div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            dismiss(toast.id);
          }}
          className="text-mut hover:text-pri"
          aria-label="Dismiss"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      {toast.description && <div className="mt-0.5 text-[11px] text-pri">{toast.description}</div>}
    </motion.div>
  );
}

/** Toasts at the top-right of the map; polite unless critical. */
export function ToastStack() {
  const toasts = useControlRoomStore((s) => s.toasts);
  const hasCritical = toasts.some((t) => t.tone === 'critical');
  return (
    <div
      className="pointer-events-none absolute right-3 top-3 z-[500] w-80 max-w-[calc(100%-24px)] space-y-2"
      aria-live={hasCritical ? 'assertive' : 'polite'}
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} />
        ))}
      </AnimatePresence>
    </div>
  );
}
