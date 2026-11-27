/**
 * Colour maps (brief Sections 6.2–6.4). Colour is never the only signal: every entry carries
 * an icon/label used alongside it.
 */
import type { BusClass, StationStatus } from '@/types/contracts';

export interface StatusStyle {
  label: string;
  color: string;
  /** Translucent background for pills. */
  bg: string;
  symbol: string;
}

export const STATION_STATUS_STYLE: Record<StationStatus, StatusStyle> = {
  normal: { label: 'Normal', color: '#22C55E', bg: 'rgba(34,197,94,0.14)', symbol: '✓' },
  cleared: { label: 'Cleared', color: '#22C55E', bg: 'rgba(34,197,94,0.14)', symbol: '✓' },
  building: { label: 'Building', color: '#F59E0B', bg: 'rgba(245,158,11,0.14)', symbol: '▲' },
  critical: { label: 'Critical', color: '#EF4444', bg: 'rgba(239,68,68,0.14)', symbol: '●' },
  recovering: { label: 'Recovering', color: '#3B82F6', bg: 'rgba(59,130,246,0.14)', symbol: '↓' },
  suspended: { label: 'Suspended', color: '#8B5CF6', bg: 'rgba(139,92,246,0.16)', symbol: '✕' },
};

export const METRO_LINE_COLOR = '#8B5CF6';
export const STALE_COLOR = '#6B7280';
export const INFO_COLOR = '#06B6D4';

export interface BusClassStyle {
  label: string;
  color: string;
  badge: string;
}

export const BUS_CLASS_STYLE: Record<BusClass | 'stale', BusClassStyle> = {
  spare: { label: 'Depot spare', color: '#14B8A6', badge: 'Spare' },
  finishing: { label: 'Finishing trip', color: '#38BDF8', badge: 'Fin' },
  light: { label: 'Light route', color: '#818CF8', badge: 'Light' },
  busy: { label: 'Busy (protected)', color: '#9CA3AF', badge: 'Busy' },
  stale: { label: 'Stale GPS', color: '#6B7280', badge: '⚠ Stale' },
};

const CORRIDOR_PALETTE: Record<string, string> = {
  S1: '#EC4899',
  S2: '#FB923C',
  S3: '#A3E635',
  S4: '#FACC15',
  S5: '#D946EF',
  S6: '#34D399',
};

export function corridorColor(corridorId: string | undefined | null): string {
  if (!corridorId) return STALE_COLOR;
  return CORRIDOR_PALETTE[corridorId] ?? '#22D3EE';
}

/** Reason chips start with ✓ / ✗ / ⚠ (brief 6.7); pick a text colour from the prefix. */
export function reasonTone(reason: string): 'positive' | 'negative' | 'warning' | 'neutral' {
  const r = reason.trim();
  if (r.startsWith('✓')) return 'positive';
  if (r.startsWith('✗') || r.startsWith('🔒')) return 'negative';
  if (r.startsWith('⚠')) return 'warning';
  return 'neutral';
}
