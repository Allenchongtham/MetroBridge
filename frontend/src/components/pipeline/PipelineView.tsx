import clsx from 'clsx';
import { Fragment } from 'react';
import {
  PIPELINE_STAGES,
  SOURCE_TOPICS,
  UI_OUTPUT_TOPICS,
  stageActivity,
} from '@/lib/pipelineStages';
import { DATA_SOURCE } from '@/lib/stream/createDataStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { PipelineStageCard } from './PipelineStageCard';

/** Link between two boxes; the dot only flows when events actually passed in the last window. */
function Connector({ flowing, tone = 'cyan' }: { flowing: boolean; tone?: 'cyan' | 'emerald' }) {
  return (
    <div className="relative flex w-7 shrink-0 items-center" aria-hidden>
      <div
        className={clsx(
          'h-0.5 w-full',
          flowing
            ? tone === 'cyan'
              ? 'bg-cyan-500/40'
              : 'bg-emerald-500/40'
            : 'bg-[var(--border-default)]',
        )}
      />
      {flowing && (
        <span
          className={clsx(
            'pipeline-dot absolute h-2 w-2 rounded-full',
            tone === 'cyan' ? 'bg-cyan-400' : 'bg-emerald-400',
          )}
        />
      )}
    </div>
  );
}

/**
 * Condense pipeline (brief 7.4, 30% of judging): sources → 11 stages → UI outputs. Rates come
 * from `pipeline-stats` (measured from emitted events in mock mode, reported by Condense live).
 */
export function PipelineView() {
  const pipeline = useControlRoomStore((s) => s.pipeline);
  const connection = useControlRoomStore((s) => s.connection);
  const invalid = useControlRoomStore((s) => s.invalidMessages);
  const streaming = connection === 'live';
  const activities = PIPELINE_STAGES.map((st) => stageActivity(pipeline[st.id]));
  const activeCount = activities.filter((a) => a === 'active').length;
  const flowing = (i: number) => streaming && activities[i] === 'active';

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center justify-between gap-3 text-xs">
        <div className="text-sec">
          Real-time <strong className="text-cyan-400">Condense</strong> stream transforms ·{' '}
          {activeCount} of {PIPELINE_STAGES.length} stages active · rates averaged over 5 s · Click
          a stage to inspect its raw JSON events
          {invalid > 0 && (
            <span className="ml-1 text-amber-400" data-testid="invalid-count">
              · ⚠ {invalid.toLocaleString('en-IN')} invalid {invalid === 1 ? 'message' : 'messages'}{' '}
              dropped
            </span>
          )}
        </div>
        <div
          className={clsx(
            'shrink-0 font-mono text-[11px]',
            streaming ? 'text-emerald-400' : 'text-amber-400',
          )}
        >
          ● {streaming ? 'Streaming' : 'Paused'} ·{' '}
          {DATA_SOURCE === 'mock'
            ? 'simulated stream (rates counted from emitted events)'
            : 'Condense live'}
        </div>
      </div>
      <div className="flex items-center gap-0 overflow-x-auto pb-1" data-testid="pipeline-strip">
        <div className="shrink-0 space-y-0.5 rounded-lg border border-line bg-base p-2 font-mono text-[11px] text-sec">
          <div className="mb-1 font-semibold text-pri">Sources (Kafka / MQTT)</div>
          {SOURCE_TOPICS.map((t) => (
            <div key={t}>• {t}</div>
          ))}
        </div>
        <Connector flowing={streaming && activities[0] === 'active'} />
        {PIPELINE_STAGES.map((stage, i) => (
          <Fragment key={stage.id}>
            <PipelineStageCard stage={stage} index={i} />
            {i < PIPELINE_STAGES.length - 1 && (
              <Connector flowing={flowing(i) && activities[i + 1] !== 'waiting'} />
            )}
          </Fragment>
        ))}
        <Connector flowing={streaming && activeCount > 0} tone="emerald" />
        <div className="shrink-0 space-y-0.5 rounded-lg border border-emerald-500/30 bg-base p-2 font-mono text-[11px] text-emerald-300">
          <div className="mb-1 font-semibold">UI WebSocket outputs</div>
          {UI_OUTPUT_TOPICS.map((t) => (
            <div key={t}>• {t}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
