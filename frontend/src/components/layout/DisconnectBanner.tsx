import { Clock, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { reconnectStream } from '@/store/streamBridge';

/** No message for this long while connected and playing means the data on screen may be old. */
export const STALE_DATA_MS = 10_000;

/**
 * Connection banners (brief 7.5): "Live data paused" when the stream is down, and "No updates"
 * when it is connected but has gone quiet. Both keep the last known state on screen.
 */
export function DisconnectBanner() {
  const connection = useControlRoomStore((s) => s.connection);
  const message = useControlRoomStore((s) => s.connectionMessage);
  const lastMessageAt = useControlRoomStore((s) => s.lastMessageAt);
  const playing = useControlRoomStore((s) => s.demo.playing);
  const now = useNow(connection === 'live' && playing && lastMessageAt !== null);

  if (connection === 'reconnecting' || connection === 'error') {
    const isError = connection === 'error';
    return (
      <div
        role="status"
        className={
          isError
            ? 'flex items-center justify-between border-b border-red-500/40 bg-red-500/15 px-4 py-1.5 text-xs font-medium text-red-400'
            : 'flex items-center justify-between border-b border-amber-500/40 bg-amber-500/15 px-4 py-1.5 text-xs font-medium text-amber-400'
        }
      >
        <div className="flex items-center gap-2">
          <WifiOff className="h-4 w-4" aria-hidden />
          <span>{message ?? 'Live data paused'}; showing last known state.</span>
        </div>
        <button
          onClick={reconnectStream}
          className="rounded border border-current/40 bg-white/5 px-2.5 py-0.5 text-xs font-medium hover:bg-white/10"
        >
          Reconnect
        </button>
      </div>
    );
  }

  const quietMs = lastMessageAt !== null ? now - lastMessageAt : 0;
  if (connection === 'live' && playing && quietMs > STALE_DATA_MS) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 border-b border-amber-500/40 bg-amber-500/15 px-4 py-1.5 text-xs font-medium text-amber-400"
      >
        <Clock className="h-4 w-4" aria-hidden />
        <span>
          No updates for {Math.round(quietMs / 1000)} s; figures on screen may be out of date.
        </span>
      </div>
    );
  }
  return null;
}

/** Wall-clock time, re-rendering once a second while `active`. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}
