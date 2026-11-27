import clsx from 'clsx';

/** Loading placeholder block. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-md bg-elevated', className)} aria-hidden />;
}
