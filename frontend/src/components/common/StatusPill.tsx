import clsx from 'clsx';
import { STATION_STATUS_STYLE } from '@/lib/colors';
import type { StationStatus } from '@/types/contracts';

interface StatusPillProps {
  status: StationStatus;
  size?: 'sm' | 'md';
  className?: string;
}

/** Text classes (not inline colours) so the light theme's darker shades apply. */
const TEXT_CLASS: Record<StationStatus, string> = {
  normal: 'text-emerald-400 border-emerald-500/30',
  cleared: 'text-emerald-400 border-emerald-500/30',
  building: 'text-amber-400 border-amber-500/30',
  critical: 'text-red-400 border-red-500/30',
  recovering: 'text-blue-400 border-blue-500/30',
  suspended: 'text-purple-300 border-purple-500/30',
};

/** Station status tag: dot + label, so colour is never the only signal. */
export function StatusPill({ status, size = 'sm', className }: StatusPillProps) {
  const style = STATION_STATUS_STYLE[status];
  return (
    <span
      className={clsx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-[4px] border bg-base font-medium',
        size === 'sm' ? 'px-1.5 py-px text-[11px]' : 'px-2 py-0.5 text-xs',
        TEXT_CLASS[status],
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: style.color }} aria-hidden />
      {style.label}
    </span>
  );
}
