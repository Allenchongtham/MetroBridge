import { useEffect } from 'react';
import { createDataStream } from '@/lib/stream/createDataStream';
import type { DataStream } from '@/lib/stream/DataStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { bindStream } from '@/store/streamBridge';

let sharedStream: DataStream | null = null;

/** Create the data stream once and pipe it into the store for the lifetime of the app. */
export function useStreamConnection(): void {
  useEffect(() => {
    sharedStream ??= createDataStream();
    const unbind = bindStream(sharedStream, (batch, invalid) =>
      useControlRoomStore.getState().receive(batch, invalid),
    );
    return unbind;
  }, []);
}
