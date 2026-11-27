import clsx from 'clsx';
import { MonitorSmartphone, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { STATIONS } from '@/data/network/networkData';
import { corridorColor } from '@/lib/colors';
import { formatClock } from '@/lib/format';
import {
  PASSENGER_TEXT,
  localStationName,
  metroAlertText,
  type PassengerLang,
} from '@/lib/i18n/passengerText';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { StationId } from '@/types/contracts';

/** Default station: the busiest one with passenger info, else MG Road. */
function defaultStation(): StationId {
  const s = useControlRoomStore.getState();
  const withInfo = Object.keys(s.passengerInfo) as StationId[];
  if (!withInfo.length) return 'mg_road';
  return withInfo.sort((a, b) => s.stations[b].waiting - s.stations[a].waiting)[0];
}

/**
 * What passengers would see (brief 7.6): a station display board and a phone notification, in
 * English or Kannada. Simulated preview only: nothing is sent to a real display or phone.
 */
export function PassengerPreview() {
  const open = useControlRoomStore((s) => s.ui.passengerPreviewOpen);
  const chosen = useControlRoomStore((s) => s.ui.passengerStationId);
  const setOpen = useControlRoomStore((s) => s.setPassengerPreviewOpen);
  const [lang, setLang] = useState<PassengerLang>('en');
  const stationId = chosen ?? (open ? defaultStation() : 'mg_road');
  const info = useControlRoomStore((s) => s.passengerInfo[stationId]);
  const metro = useControlRoomStore((s) => s.incident.metro);
  const now = useControlRoomStore((s) => s.simClock.now);

  const t = PASSENGER_TEXT[lang];
  const name = localStationName(stationId, lang);
  const alert = metroAlertText(metro, lang);
  const lines = info?.lines ?? [];
  const best = lines[0];

  return (
    <Modal
      open={open}
      size="lg"
      onClose={() => setOpen(false)}
      icon={<MonitorSmartphone className="h-4 w-4 text-blue-400" />}
      title={
        <span className="flex items-center gap-2">
          Passenger info preview
          <span className="rounded-full border border-amber-500/40 bg-amber-500/[0.07] px-2 py-0.5 font-mono text-[11px] font-normal text-amber-400">
            SIMULATED
          </span>
        </span>
      }
      headerExtra={
        <>
          <select
            aria-label="Station"
            value={stationId}
            onChange={(e) => setOpen(true, e.target.value as StationId)}
            className="rounded-md border border-line bg-base px-2 py-1 text-xs text-pri"
          >
            {STATIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <div
            className="flex overflow-hidden rounded-md border border-line text-xs"
            role="group"
            aria-label="Language"
          >
            {(['en', 'kn'] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                aria-pressed={lang === l}
                className={clsx(
                  'px-2.5 py-1 font-medium',
                  lang === l ? 'bg-blue-500/[0.07] text-blue-300' : 'text-sec',
                )}
              >
                {l === 'en' ? 'English' : 'ಕನ್ನಡ'}
              </button>
            ))}
          </div>
        </>
      }
    >
      <div className="space-y-5 p-5" lang={lang}>
        {/* Station display board: always dark, like the real hardware. */}
        <div className="space-y-4 rounded-[5px] border border-[#2E3A4E] bg-[#0B0F14] p-5 text-white">
          <div className="flex items-center justify-between border-b border-gray-800 pb-3">
            <div className="text-xl font-bold tracking-wide">
              {lang === 'en' ? name.toUpperCase() : name}
            </div>
            <div className="font-mono text-lg text-blue-400">
              {now ? formatClock(now, false) : '--:--'}
            </div>
          </div>
          {alert ? (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/[0.07] px-3 py-2 text-sm font-medium text-amber-300">
              {alert}
            </div>
          ) : (
            <div className="rounded-md border border-emerald-500/40 bg-emerald-500/[0.07] px-3 py-2 text-sm font-medium text-emerald-300">
              {t.normal}
            </div>
          )}
          {alert && (
            <div className="space-y-2">
              <div className="text-xs font-semibold tracking-wider text-gray-400">
                {t.freeShuttles}
              </div>
              {lines.length === 0 ? (
                <div className="rounded-md border border-white/10 bg-white/5 p-2.5 text-sm text-gray-300">
                  {t.noShuttle}
                </div>
              ) : (
                lines.map((l) => (
                  <div
                    key={l.corridor_id}
                    className="flex items-center justify-between rounded-md border border-white/10 bg-white/5 p-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ background: corridorColor(l.corridor_id) }}
                      />
                      <span className="font-mono font-bold">{l.corridor_id}</span>
                      <span className="font-medium">{t.towards(localStationName(l.to, lang))}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs">
                      <span className="rounded bg-white/10 px-2 py-0.5">{t.gate(l.gate)}</span>
                      <span className="font-semibold text-emerald-400">{t.every(l.every_min)}</span>
                      {l.next_min !== undefined && (
                        <span className="text-blue-300">{t.nextIn(l.next_min)}</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Phone notification */}
        <div className="flex items-start gap-3 rounded-md border border-line bg-base p-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-purple-500/20 text-purple-400">
            <Smartphone className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs font-semibold text-sec">{t.phoneTitle}</div>
            <div className="mt-0.5 text-sm text-pri">
              {!alert
                ? t.normal
                : best
                  ? t.phone(
                      name,
                      localStationName(best.to, lang),
                      best.every_min,
                      t.gate(best.gate),
                    )
                  : t.phoneNone(name)}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-mut" lang="en">
          Preview only: nothing is sent to a real display or phone. Content comes from the
          `passenger-info` topic. Kannada copy is pending native-speaker review.
        </p>
      </div>
    </Modal>
  );
}
