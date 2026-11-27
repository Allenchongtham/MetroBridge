import clsx from 'clsx';
import { memo } from 'react';
import { formatRate, stageActivity, type PipelineStageDefinition } from '@/lib/pipelineStages';
import { formatClock } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';

const ACTIVITY_STYLE = {
  active: { dot: 'bg-emerald-400', label: 'Active' },
  quiet: { dot: 'bg-gray-400', label: 'Quiet' },
  waiting: { dot: 'border border-gray-500 bg-transparent', label: 'No data yet' },
};

/** One Condense stage: live in/out rate, last output time; click to inspect raw events. */
export const PipelineStageCard = memo(function PipelineStageCard({
  stage,
  index,
}: {
  stage: PipelineStageDefinition;
  index: number;
}) {
  const stats = useControlRoomStore((s) => s.pipeline[stage.id]);
  const open = useControlRoomStore((s) => s.openPipelineStage);
  const activity = stageActivity(stats);
  const style = ACTIVITY_STYLE[activity];
  const hasOutput = (stats?.sample_out?.length ?? 0) > 0;

  return (
    <button
      onClick={() => open(stage.id)}
      title={stage.description}
      data-testid={`stage-${stage.id}`}
      className={clsx(
        'relative w-40 shrink-0 space-y-1 overflow-hidden rounded-[5px] border border-line-strong bg-elevated px-2.5 py-2 text-left transition-colors hover:bg-hover',
        activity !== 'active' && 'opacity-80',
      )}
    >
      {/* Re-keyed on every new output so the flash replays. */}
      {hasOutput && (
        <span
          key={stats!.last_event_ts}
          className="event-flash pointer-events-none absolute inset-0"
        />
      )}
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-xs font-semibold text-pri">
          <span className="sr-only">Stage {index + 1}: </span>
          {stage.label}
        </span>
        <span
          className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', style.dot)}
          title={style.label}
        />
        <span className="sr-only">({style.label}, open inspector)</span>
      </div>
      <div className="font-mono text-[11px] tabular-nums text-sec">
        {formatRate(stats?.in_per_s ?? 0)} in/s → {formatRate(stats?.out_per_s ?? 0)} out/s
      </div>
      <div className="flex justify-between gap-2 font-mono text-[10px] text-mut">
        <span className="truncate">{stage.id}</span>
        <span className="shrink-0" title={stage.outputs.join(', ')}>
          {hasOutput ? formatClock(stats!.last_event_ts, false) : style.label.toLowerCase()}
        </span>
      </div>
    </button>
  );
});
