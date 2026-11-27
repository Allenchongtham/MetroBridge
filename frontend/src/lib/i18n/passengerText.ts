/**
 * Passenger-facing copy in English and Kannada (brief 7.6). Kept short and free of case
 * suffixes on station names so names can be substituted safely.
 * Kannada wording should be reviewed by a native speaker before any real use.
 */
import { STATIONS, STATION_BY_ID, stationName } from '@/data/network/networkData';
import type { MetroStatus, StationId } from '@/types/contracts';

export type PassengerLang = 'en' | 'kn';

const LINE_NAME = { en: 'Purple Line', kn: 'ನೇರಳೆ ಮಾರ್ಗ' };

/** Station name in the chosen language; accepts a station ID or an English station name. */
export function localStationName(idOrName: string, lang: PassengerLang): string {
  const info = STATION_BY_ID[idOrName as StationId] ?? STATIONS.find((s) => s.name === idOrName);
  if (!info) return idOrName;
  return lang === 'kn' ? info.nameKn : info.name;
}

export const PASSENGER_TEXT = {
  en: {
    freeShuttles: 'FREE SHUTTLE BUSES',
    towards: (to: string) => `to ${to}`,
    every: (min: number) => `every ${min} min`,
    nextIn: (min: number) => (min <= 0 ? 'arriving' : `next in ${min} min`),
    noShuttle: 'No shuttle service from this station. Please follow staff instructions.',
    normal: `${LINE_NAME.en} running normally.`,
    phoneTitle: 'Phone notification (simulated)',
    phone: (from: string, to: string, min: number, gate: string) =>
      `Free shuttle bus: ${from} → ${to}, every ~${min} min, ${gate}.`,
    phoneNone: (from: string) =>
      `${LINE_NAME.en} disruption near ${from}. Follow station announcements.`,
    gate: (gate: string) => gate,
  },
  kn: {
    freeShuttles: 'ಉಚಿತ ಶಟಲ್ ಬಸ್‌ಗಳು',
    towards: (to: string) => `${to} ಕಡೆಗೆ`,
    every: (min: number) => `ಪ್ರತಿ ${min} ನಿಮಿಷಕ್ಕೆ`,
    nextIn: (min: number) => (min <= 0 ? 'ಬರುತ್ತಿದೆ' : `ಮುಂದಿನ ಬಸ್ ${min} ನಿಮಿಷದಲ್ಲಿ`),
    noShuttle: 'ಈ ನಿಲ್ದಾಣದಿಂದ ಶಟಲ್ ಸೇವೆ ಇಲ್ಲ. ದಯವಿಟ್ಟು ಸಿಬ್ಬಂದಿಯ ಸೂಚನೆಗಳನ್ನು ಅನುಸರಿಸಿ.',
    normal: `${LINE_NAME.kn}ದ ಮೆಟ್ರೋ ಸೇವೆ ಸಾಮಾನ್ಯವಾಗಿದೆ.`,
    phoneTitle: 'ಫೋನ್ ಅಧಿಸೂಚನೆ (ಅನುಕರಣೆ)',
    phone: (from: string, to: string, min: number, gate: string) =>
      `ಉಚಿತ ಶಟಲ್ ಬಸ್: ${from} → ${to}, ಪ್ರತಿ ~${min} ನಿಮಿಷಕ್ಕೆ, ${gate}.`,
    phoneNone: (from: string) => `${from}: ಮೆಟ್ರೋ ಸೇವೆಯಲ್ಲಿ ಅಡಚಣೆ. ನಿಲ್ದಾಣದ ಪ್ರಕಟಣೆಗಳನ್ನು ಅನುಸರಿಸಿ.`,
    gate: (gate: string) => gate.replace(/^Gate\s*/i, 'ಗೇಟ್ '),
  },
};

/** Alert line for the display board, from the current metro status. */
export function metroAlertText(
  metro: MetroStatus | undefined,
  lang: PassengerLang,
): string | undefined {
  if (!metro || metro.status === 'normal') return undefined;
  const a = metro.from ? localStationName(metro.from, lang) : '';
  const b = metro.to ? localStationName(metro.to, lang) : '';
  const section = a && b;
  if (lang === 'en') {
    if (metro.status === 'suspended')
      return `⚠ ${LINE_NAME.en} suspended${section ? ` between ${stationName(metro.from!)} & ${stationName(metro.to!)}` : ''}`;
    if (metro.status === 'partial')
      return `⚠ ${LINE_NAME.en} running with delays${section ? ` between ${stationName(metro.from!)} & ${stationName(metro.to!)}` : ''}`;
    return `✓ ${LINE_NAME.en} service resumed. Shuttles finishing their trips.`;
  }
  if (metro.status === 'suspended')
    return `⚠ ${section ? `${a} – ${b} ನಡುವೆ ` : ''}${LINE_NAME.kn}ದ ಮೆಟ್ರೋ ಸೇವೆ ಸ್ಥಗಿತಗೊಂಡಿದೆ`;
  if (metro.status === 'partial')
    return `⚠ ${section ? `${a} – ${b} ನಡುವೆ ` : ''}${LINE_NAME.kn}ದ ಮೆಟ್ರೋ ಸೇವೆ ವಿಳಂಬವಾಗಿದೆ`;
  return `✓ ${LINE_NAME.kn}ದ ಮೆಟ್ರೋ ಸೇವೆ ಪುನರಾರಂಭಗೊಂಡಿದೆ.`;
}
