import clsx from 'clsx';
import { CircleCheck, Download } from 'lucide-react';
import { BUS_CLASS_STYLE } from '@/lib/colors';
import { formatClock, formatEstimate, formatMinutes, minutesBetween } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { buildIncidentReport } from '@/lib/incidentReport';
import type { BusClass } from '@/types/contracts';
import { LazyStrandedChart } from '@/components/summary/LazyStrandedChart';

/** After the incident (brief 7.3 "summary" mode): outcome numbers, chart, data table. */
export function IncidentSummary() {
  const summary = useControlRoomStore((s) => s.summary);
  const metroLine = useControlRoomStore((s) => s.incident.metro?.line);
  const restoredAt = useControlRoomStore((s) => s.incident.restoredAt);
  const history = useControlRoomStore((s) => s.totalHistory);
  if (!summary) return null;

  const duration = minutesBetween(summary.start, summary.end);
  const approvedAt =
    summary.time_to_plan_min > 0
      ? new Date(Date.parse(summary.start) + summary.time_to_plan_min * 60000).toISOString()
      : undefined;
  const usedTotal = Object.values(summary.buses_used).reduce((a, b) => a + b, 0);
  const tableRows = history.filter((_, i) => i % 10 === 0 || i === history.length - 1);

  return (
    <>
      <div className="space-y-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
          <CircleCheck className="h-4 w-4" />
          <span>Incident {summary.incident_id} resolved</span>
        </div>
        <div className="text-xs text-sec">
          {formatClock(summary.start, false)} → {formatClock(summary.end, false)} (
          {formatMinutes(duration)}) · {metroLine ?? 'Metro'} restored
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-xs" data-testid="summary-stats">
        <Stat label="Peak stranded" value={formatEstimate(summary.peak_stranded)} />
        <Stat label="People moved" value={formatEstimate(summary.moved)} tone="text-emerald-400" />
        <Stat label="Avg wait (est.)" value={`${summary.avg_wait_min} min`} />
        <Stat
          label="Time to approved plan"
          value={`${summary.time_to_plan_min} min`}
          tone="text-cyan-400"
        />
        <Stat
          label="Busy routes affected"
          value={String(summary.busy_routes_affected)}
          tone={summary.busy_routes_affected === 0 ? 'text-emerald-400' : 'text-red-400'}
        />
        <Stat label="Rebalances" value={String(summary.rebalances)} />
      </div>

      <section className="space-y-1.5">
        <h3 className="section-label">Buses used ({usedTotal})</h3>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(summary.buses_used).map(([cls, n]) => {
            const style = BUS_CLASS_STYLE[cls as BusClass];
            return (
              <span
                key={cls}
                className="flex items-center gap-1.5 rounded-full border border-line bg-base px-2 py-0.5 text-[11px] text-pri"
              >
                <span
                  className="h-2 w-2 rounded-sm"
                  style={{ background: style?.color ?? '#9CA3AF' }}
                />
                {n} {(style?.label ?? cls).toLowerCase()}
              </span>
            );
          })}
        </div>
      </section>

      <section className="space-y-1.5">
        <h3 className="section-label">Total stranded over the incident</h3>
        <div className="rounded-lg border border-line bg-base p-2">
          <LazyStrandedChart points={history} approvedAt={approvedAt} restoredAt={restoredAt} />
        </div>
        <details className="text-xs">
          <summary className="cursor-pointer text-sec hover:text-pri">View as table</summary>
          <table className="mt-1.5 w-full font-mono text-[11px]">
            <thead>
              <tr className="text-left text-mut">
                <th className="py-0.5 font-medium">Time</th>
                <th className="py-0.5 text-right font-medium">Stranded</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((p) => (
                <tr key={p.ts} className="border-t border-line text-pri">
                  <td className="py-0.5">{formatClock(p.ts, false)}</td>
                  <td className="py-0.5 text-right">{formatEstimate(p.waiting)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
    </>
  );
}

/** Footer: Export JSON · Close incident. */
export function IncidentSummaryFooter() {
  const closeIncident = useControlRoomStore((s) => s.closeIncident);
  const exportReport = () => {
    const s = useControlRoomStore.getState();
    const report = buildIncidentReport(s);
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.summary?.incident_id ?? 'incident'}-report.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        onClick={exportReport}
        className="flex h-10 items-center justify-center gap-1.5 rounded-md border border-line text-xs font-medium text-pri hover:border-cyan-500/50"
      >
        <Download className="h-3.5 w-3.5" /> Export JSON
      </button>
      <button
        onClick={closeIncident}
        className="h-10 rounded-md bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500"
      >
        Close incident
      </button>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = 'text-pri',
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border border-line bg-base p-3">
      <div className="text-sec">{label}</div>
      <div className={clsx('text-lg font-semibold tabular-nums', tone)}>{value}</div>
    </div>
  );
}
