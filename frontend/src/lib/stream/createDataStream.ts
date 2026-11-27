/** Picks the data source from VITE_DATA_SOURCE ("mock" by default, or "live"). */
import type { DataStream } from './DataStream';
import { LiveStream } from './LiveStream';
import { MockStream } from './MockStream';

export type DataSourceKind = 'mock' | 'live';

export const DATA_SOURCE: DataSourceKind =
  import.meta.env.VITE_DATA_SOURCE === 'live' ? 'live' : 'mock';

export function createDataStream(kind: DataSourceKind = DATA_SOURCE): DataStream {
  if (kind === 'live') {
    const url = import.meta.env.VITE_WS_URL ?? 'ws://localhost:8000/ws';
    return new LiveStream(url);
  }
  return new MockStream({ loadTestBuses: loadTestBusesFromUrl() });
}

/** Mock data only: `?loadtest=120` adds synthetic buses for the performance check (brief 13). */
function loadTestBusesFromUrl(): number {
  if (typeof window === 'undefined') return 0;
  const n = Number(new URLSearchParams(window.location.search).get('loadtest'));
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 500) : 0;
}
