/**
 * Connects a DataStream to the store. Incoming envelopes are validated again (both mock and
 * live go through the same path) and applied in one batch per animation frame.
 */
import type { DataStream } from '@/lib/stream/DataStream';
import { parseEnvelope, type Envelope, type OutgoingAction } from '@/types/contracts';

let activeStream: DataStream | null = null;

type BatchSink = (envelopes: Envelope[], invalidCount: number) => void;

const scheduleFrame: (cb: () => void) => void =
  typeof requestAnimationFrame === 'function'
    ? (cb) => requestAnimationFrame(() => cb())
    : (cb) => setTimeout(cb, 16);

export function bindStream(
  stream: DataStream,
  sink: BatchSink,
  options: { batchPerFrame?: boolean } = {},
): () => void {
  const batchPerFrame = options.batchPerFrame ?? true;
  activeStream = stream;
  let queue: Envelope[] = [];
  let invalid = 0;
  let scheduled = false;

  const flush = () => {
    scheduled = false;
    const batch = queue;
    const bad = invalid;
    queue = [];
    invalid = 0;
    if (batch.length || bad) sink(batch, bad);
  };

  const unsubscribe = stream.subscribe((raw) => {
    const msg = parseEnvelope(raw);
    if (msg) queue.push(msg);
    else invalid += 1;
    if (!batchPerFrame) {
      flush();
      return;
    }
    if (!scheduled) {
      scheduled = true;
      scheduleFrame(flush);
    }
  });

  stream.connect();

  return () => {
    unsubscribe();
    stream.disconnect();
    if (activeStream === stream) activeStream = null;
  };
}

/** Send a controller action through the active stream (no-op if none is bound). */
export function sendAction(action: OutgoingAction): void {
  if (!activeStream) {
    console.warn('[streamBridge] no stream bound; dropped action', action.action);
    return;
  }
  activeStream.send(action);
}

export function reconnectStream(): void {
  activeStream?.connect();
}
