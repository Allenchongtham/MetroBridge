/**
 * Counts the envelopes the mock actually emits and reports them per pipeline stage as
 * `pipeline-stats` messages, with the last few raw samples in and out. In live mode the real
 * Condense pipeline reports these numbers instead.
 */
import { PIPELINE_STAGES } from '@/lib/pipelineStages';
import type { Envelope, EnvelopeData } from '@/types/contracts';

const SAMPLE_LIMIT = 5;
/** Rates are averaged over the last N flush windows (~5 s) so slow topics don't flicker to 0. */
const RATE_WINDOWS = 5;

interface StageCounter {
  inCount: number;
  outCount: number;
  lastEventTs?: string;
  sampleIn: Envelope[];
  sampleOut: Envelope[];
  /** Recent windows: [inCount, outCount, seconds]. */
  history: [number, number, number][];
}

export class PipelineMeter {
  private counters = new Map<string, StageCounter>();
  private windowStartMs: number;

  constructor(private readonly nowMs: () => number) {
    this.windowStartMs = nowMs();
    for (const stage of PIPELINE_STAGES) {
      this.counters.set(stage.id, {
        inCount: 0,
        outCount: 0,
        sampleIn: [],
        sampleOut: [],
        history: [],
      });
    }
  }

  record(msg: Envelope): void {
    if (msg.type === 'pipeline-stats' || msg.type === 'system') return;
    for (const stage of PIPELINE_STAGES) {
      const c = this.counters.get(stage.id)!;
      if (stage.inputs.includes(msg.type)) {
        c.inCount += 1;
        pushCapped(c.sampleIn, msg);
      }
      if (stage.outputs.includes(msg.type)) {
        c.outCount += 1;
        c.lastEventTs = msg.ts;
        pushCapped(c.sampleOut, msg);
      }
    }
  }

  /** Close the current window and return one stats payload per stage. */
  flush(fallbackTs: string): EnvelopeData<'pipeline-stats'>[] {
    const now = this.nowMs();
    const seconds = Math.max(0.25, (now - this.windowStartMs) / 1000);
    this.windowStartMs = now;
    return PIPELINE_STAGES.map((stage) => {
      const c = this.counters.get(stage.id)!;
      c.history.push([c.inCount, c.outCount, seconds]);
      if (c.history.length > RATE_WINDOWS) c.history.shift();
      const [ins, outs, secs] = c.history.reduce(
        (acc, [i, o, s]) => [acc[0] + i, acc[1] + o, acc[2] + s],
        [0, 0, 0],
      );
      const stats = {
        stage: stage.id,
        in_per_s: round1(ins / secs),
        out_per_s: round1(outs / secs),
        last_event_ts: c.lastEventTs ?? fallbackTs,
        sample_in: [...c.sampleIn],
        sample_out: [...c.sampleOut],
      };
      c.inCount = 0;
      c.outCount = 0;
      return stats;
    });
  }
}

function pushCapped(list: Envelope[], msg: Envelope) {
  list.push(msg);
  if (list.length > SAMPLE_LIMIT) list.shift();
}

function round1(v: number) {
  return Math.round(v * 10) / 10;
}
