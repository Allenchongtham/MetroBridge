import { lazy, Suspense, type ComponentProps } from 'react';
import { Skeleton } from '@/components/common/Skeleton';

/** Recharts is large, so the chart loads on first use (station detail or summary). */
const StrandedChart = lazy(() =>
  import('./StrandedChart').then((m) => ({ default: m.StrandedChart })),
);

export function LazyStrandedChart(props: ComponentProps<typeof StrandedChart>) {
  return (
    <Suspense fallback={<Skeleton className={props.heightClass ?? 'h-44'} />}>
      <StrandedChart {...props} />
    </Suspense>
  );
}
