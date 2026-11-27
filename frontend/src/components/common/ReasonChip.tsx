import clsx from 'clsx';
import { reasonTone } from '@/lib/colors';

const TONE_CLASS = {
  positive: 'text-emerald-400',
  negative: 'text-gray-400',
  warning: 'text-amber-400',
  neutral: 'text-sec',
} as const;

interface ReasonChipProps {
  reason: string;
  variant?: 'chip' | 'inline';
}

/** A reason that starts with ✓ / ✗ / ⚠ (brief 6.7), coloured by its prefix. */
export function ReasonChip({ reason, variant = 'chip' }: ReasonChipProps) {
  const tone = TONE_CLASS[reasonTone(reason)];
  if (variant === 'inline') return <span className={clsx('text-[11px]', tone)}>{reason}</span>;
  return (
    <span className={clsx('rounded-md border border-line bg-base px-2 py-0.5 text-[11px]', tone)}>
      {reason}
    </span>
  );
}
