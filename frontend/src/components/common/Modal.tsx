import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import clsx from 'clsx';

interface ModalProps {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  headerExtra?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
}

const SIZE = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-3xl' };

/** Centered dialog (Esc closes via the global shortcut handler). */
export function Modal({
  open,
  title,
  onClose,
  children,
  headerExtra,
  size = 'md',
  icon,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => previous?.focus?.();
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 p-3.5 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={clsx(
          'flex max-h-[90vh] w-full flex-col overflow-hidden rounded-md border border-line bg-panel shadow-2xl outline-none',
          SIZE[size],
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon}
            <h3 className="truncate text-base font-semibold text-pri">{title}</h3>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerExtra}
            <button
              onClick={onClose}
              className="rounded p-1 text-sec hover:text-pri"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
