import clsx from 'clsx';
import { STATION_STATUS_STYLE } from '@/lib/colors';
import type { StationStatus } from '@/types/contracts';

interface StatusPillProps {
  status: StationStatus;
  size?: 'sm' | 'md';
  className?: string;
}

/** Station status: colour + symbol + label, never colour alone. */
export function StatusPill({ status, size = 'sm', className }: StatusPillProps) {
  const style = STATION_STATUS_STYLE[status];
  return (
    <span
      className={clsx(
        'inline-flex shrink-0 items-center gap-1 rounded-full font-semibold uppercase tracking-wide',
        size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
        className,
      )}
      style={{ background: style.bg, color: style.color }}
    >
      <span aria-hidden>{style.symbol}</span>
      {style.label}
    </span>
  );
}
