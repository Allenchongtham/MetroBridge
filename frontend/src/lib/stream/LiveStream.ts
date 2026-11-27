/**
 * WebSocket client for the backend gateway (used when VITE_DATA_SOURCE=live).
 * Validates every incoming message, reconnects with exponential backoff, and reports
 * connection changes as `system` envelopes so the UI handles them like any other message.
 */
import { parseEnvelope, type OutgoingAction } from '@/types/contracts';
import { toIstIso } from '@/lib/format';
import {
  SubscriberSet,
  type DataStream,
  type EnvelopeHandler,
  type StreamStatus,
} from './DataStream';

const MIN_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 15000;

export class LiveStream implements DataStream {
  private socket: WebSocket | null = null;
  private subscribers = new SubscriberSet();
  private currentStatus: StreamStatus = 'connecting';
  private backoffMs = MIN_BACKOFF_MS;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedByUser = false;
  private outbox: OutgoingAction[] = [];

  constructor(private readonly url: string) {}

  connect(): void {
    this.closedByUser = false;
    this.open();
  }

  disconnect(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.socket?.close();
    this.socket = null;
  }

  subscribe(handler: EnvelopeHandler): () => void {
    return this.subscribers.add(handler);
  }

  send(action: OutgoingAction): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(action));
    } else {
      this.outbox.push(action);
    }
  }

  status(): StreamStatus {
    return this.currentStatus;
  }

  private open(): void {
    this.setStatus(this.currentStatus === 'live' ? 'reconnecting' : this.currentStatus);
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch (err) {
      console.error('[LiveStream] cannot open socket', err);
      this.setStatus('error', 'Cannot open WebSocket');
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    // Every handler ignores a socket that is no longer the current one (e.g. the one React
    // StrictMode opened and closed on its first mount), so messages are never delivered twice.
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.backoffMs = MIN_BACKOFF_MS;
      this.setStatus('live');
      const pending = this.outbox.splice(0);
      pending.forEach((a) => socket.send(JSON.stringify(a)));
    };

    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      let raw: unknown;
      try {
        raw = JSON.parse(String(event.data));
      } catch {
        console.warn('[LiveStream] dropped non-JSON message');
        return;
      }
      const msg = parseEnvelope(raw);
      if (msg) this.subscribers.emit(msg);
    };

    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.closedByUser) return;
      this.setStatus('reconnecting', 'Live data paused; reconnecting');
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      // onclose follows; nothing else to do here.
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.open(), this.backoffMs);
    this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
  }

  private setStatus(next: StreamStatus, message?: string): void {
    if (next === this.currentStatus && next !== 'error') return;
    this.currentStatus = next;
    const kind = next === 'live' ? 'connected' : next === 'error' ? 'error' : 'reconnecting';
    this.subscribers.emit({ type: 'system', ts: toIstIso(Date.now()), data: { kind, message } });
  }
}
