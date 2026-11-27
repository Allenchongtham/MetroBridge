import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveStream } from '../LiveStream';

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  onerror?: () => void;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send() {}
  close() {} // the real close event arrives later; tests fire it by hand
}

const metro = JSON.stringify({
  type: 'metro-status',
  ts: '2026-11-28T18:30:00+05:30',
  data: { line: 'purple', status: 'normal' },
});

describe('LiveStream', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    FakeSocket.all = [];
  });

  it('delivers each message once after a StrictMode connect / disconnect / connect', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
    const stream = new LiveStream('ws://test/ws');
    const got: string[] = [];
    stream.subscribe((m) => got.push(m.type));

    stream.connect();
    stream.disconnect();
    stream.connect();
    const [first, second] = FakeSocket.all;
    first.onclose?.(); // late close of the first socket must not touch the second
    second.readyState = 1;
    second.onopen?.();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(2);

    first.onmessage?.({ data: metro });
    second.onmessage?.({ data: metro });
    expect(got.filter((t) => t === 'metro-status')).toHaveLength(1);
  });
});
