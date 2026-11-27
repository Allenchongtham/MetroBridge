import clsx from 'clsx';
import { Braces, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { formatClock } from '@/lib/format';
import { PIPELINE_STAGES, formatRate, stageActivity } from '@/lib/pipelineStages';
import { DATA_SOURCE } from '@/lib/stream/createDataStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { PipelineStageState } from '@/store/storeTypes';

/** Stage inspector (brief 7.4): last 5 raw events in and out, as JSON. Can be paused to read. */
export function PipelineEventDrawer() {
  const stageId = useControlRoomStore((s) => s.ui.pipelineStageOpen);
  const live = useControlRoomStore((s) => (stageId ? s.pipeline[stageId] : undefined));
  const close = useControlRoomStore((s) => s.openPipelineStage);
  const [frozen, setFrozen] = useState<PipelineStageState | undefined>();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setPaused(false);
    setFrozen(undefined);
  }, [stageId]);

  const stage = PIPELINE_STAGES.find((s) => s.id === stageId);
  if (!stage) return null;
  const stats = paused ? frozen : live;
  const togglePause = () => {
    if (paused) setPaused(false);
    else {
      setFrozen(live);
      setPaused(true);
    }
  };

  return (
    <Modal
      open
      size="lg"
      onClose={() => close(undefined)}
      icon={<Braces className="h-4 w-4 text-blue-400" />}
      title={
        <span>
          Condense stage · {stage.label}{' '}
          <span className="font-mono text-xs font-normal text-mut">{stage.id}</span>
        </span>
      }
      headerExtra={
        <button
          onClick={togglePause}
          className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] font-medium text-sec hover:text-pri"
          aria-pressed={paused}
        >
          {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          {paused ? 'Resume' : 'Pause updates'}
        </button>
      }
    >
      <div className="space-y-4 p-5 text-xs">
        <p className="text-sec">{stage.description}</p>
        <div className="grid grid-cols-3 gap-2">
          <Fact label="In" value={`${formatRate(stats?.in_per_s ?? 0)} events/s`} />
          <Fact label="Out" value={`${formatRate(stats?.out_per_s ?? 0)} events/s`} />
          <Fact
            label="Status"
            value={
              { active: 'Active', quiet: 'Quiet', waiting: 'No data yet' }[stageActivity(stats)]
            }
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TopicList label="Consumes" topics={stage.inputs} />
          <TopicList label="Produces" topics={stage.outputs} />
        </div>
        <SampleList title="Last events in" samples={stats?.sample_in} tone="in" />
        <SampleList title="Last events out" samples={stats?.sample_out} tone="out" />
        <p className="text-[11px] text-mut">
          {DATA_SOURCE === 'mock'
            ? 'Simulated: the browser mock stream counts the events it actually emits per stage. With the backend connected, Condense reports these numbers.'
            : 'Reported by the Condense pipeline.'}
          {paused && ' Updates paused.'}
        </p>
      </div>
    </Modal>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line bg-base p-2.5">
      <div className="text-mut">{label}</div>
      <div className="font-mono font-semibold text-pri">{value}</div>
    </div>
  );
}

function TopicList({ label, topics }: { label: string; topics: string[] }) {
  return (
    <div>
      <div className="section-label mb-1">{label}</div>
      <div className="flex flex-wrap gap-1">
        {topics.map((t) => (
          <span
            key={t}
            className="rounded border border-line bg-base px-1.5 py-0.5 font-mono text-[11px] text-pri"
          >
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

interface RawEnvelope {
  type?: string;
  ts?: string;
}

function SampleList({
  title,
  samples,
  tone,
}: {
  title: string;
  samples?: unknown[];
  tone: 'in' | 'out';
}) {
  const list = [...(samples ?? [])].reverse() as RawEnvelope[];
  return (
    <section>
      <div className="section-label mb-1.5">
        {title} ({list.length}, newest first)
      </div>
      {list.length === 0 ? (
        <div className="rounded-md border border-dashed border-line p-3 text-mut">
          No events yet.
        </div>
      ) : (
        <div className="space-y-1.5">
          {list.map((env, i) => (
            <details
              key={`${env.ts}-${i}`}
              open={i === 0}
              className="rounded-md border border-line bg-base"
            >
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-1.5 font-mono text-[11px]">
                <span className={clsx(tone === 'in' ? 'text-blue-400' : 'text-emerald-400')}>
                  {env.type}
                </span>
                <span className="text-mut">{env.ts ? formatClock(env.ts) : ''}</span>
              </summary>
              <pre
                className={clsx(
                  'overflow-x-auto border-t border-line px-3 py-2 font-mono text-[11px] leading-relaxed',
                  tone === 'in' ? 'text-blue-300' : 'text-emerald-300',
                )}
              >
                {JSON.stringify(env, null, 2)}
              </pre>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
