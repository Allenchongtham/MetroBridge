/**
 * The one interface the UI talks to (brief 8.3). MockStream and LiveStream both implement it,
 * so switching VITE_DATA_SOURCE between "mock" and "live" needs no component changes.
 */
import type { Envelope, OutgoingAction } from '@/types/contracts';

export type StreamStatus = 'connecting' | 'live' | 'reconnecting' | 'error';

export type EnvelopeHandler = (msg: Envelope) => void;

export interface DataStream {
  connect(): void;
  disconnect(): void;
  /** Returns an unsubscribe function. */
  subscribe(handler: EnvelopeHandler): () => void;
  send(action: OutgoingAction): void;
  status(): StreamStatus;
}

/** Shared subscriber bookkeeping for stream implementations. */
export class SubscriberSet {
  private handlers = new Set<EnvelopeHandler>();

  add(handler: EnvelopeHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  emit(msg: Envelope): void {
    for (const h of this.handlers) {
      try {
        h(msg);
      } catch (err) {
        console.error('[stream] subscriber failed', err);
      }
    }
  }
}
