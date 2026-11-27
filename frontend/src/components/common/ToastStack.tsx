import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { Toast } from '@/store/storeTypes';

/** Left accent bar per tone; text stays in neutral ink. */
const TONE = {
  info: 'border-l-blue-500',
  success: 'border-l-emerald-500',
  warning: 'border-l-amber-500',
  critical: 'border-l-red-500',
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
        'pointer-events-auto rounded-[5px] border border-l-[3px] border-line-strong bg-panel px-3.5 py-2.5 shadow-[var(--panel-shadow)]',
        TONE[toast.tone],
        toast.target && 'cursor-pointer',
      )}
      onClick={toast.target ? open : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-[13px] font-semibold text-pri">{toast.title}</div>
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
      {toast.description && (
        <div className="mt-0.5 text-xs leading-snug text-sec">{toast.description}</div>
      )}
    </motion.div>
  );
}

/** Toasts at the bottom-right of the map, newest at the bottom; polite unless critical. */
export function ToastStack() {
  const toasts = useControlRoomStore((s) => s.toasts);
  const hasCritical = toasts.some((t) => t.tone === 'critical');
  return (
    <div
      className="pointer-events-none absolute bottom-7 right-3 z-[500] flex w-[300px] max-w-[calc(100%-24px)] flex-col-reverse gap-2"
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
