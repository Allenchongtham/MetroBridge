/** Cached Leaflet divIcons so markers are reused instead of rebuilt on every update. */
import L from 'leaflet';

const busIconCache = new Map<string, L.DivIcon>();

export function busIcon(
  color: string,
  badge: string,
  stale: boolean,
  selected: boolean,
  compact = false,
): L.DivIcon {
  const key = `${color}|${badge}|${stale}|${selected}|${compact}`;
  let icon = busIconCache.get(key);
  if (!icon && compact) {
    const size = selected ? 14 : 10;
    const border = stale
      ? '2px dashed #9CA3AF'
      : `2px solid ${selected ? '#FFFFFF' : 'var(--map-marker-outline)'}`;
    icon = L.divIcon({
      className: 'map-div-icon bus-marker',
      html: `<div style="width:${size}px;height:${size}px;border-radius:3px;background:${stale ? '#374151' : color};border:${border};box-shadow:0 1px 3px rgba(0,0,0,.5);"></div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    busIconCache.set(key, icon);
  }
  if (!icon) {
    const border = stale
      ? '2px dashed #9CA3AF'
      : `2px solid ${selected ? '#FFFFFF' : 'var(--map-marker-outline)'}`;
    icon = L.divIcon({
      className: 'map-div-icon bus-marker',
      html: `<div style="display:inline-flex;align-items:center;justify-content:center;padding:1px 5px;border-radius:999px;background:${stale ? '#374151' : color};color:${stale ? '#E5E7EB' : '#0F1419'};border:${border};font:700 9px Inter,sans-serif;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.45);${selected ? 'transform:scale(1.25);' : ''}">${badge}</div>`,
      iconSize: [40, 16],
      iconAnchor: [20, 8],
    });
    busIconCache.set(key, icon);
  }
  return icon;
}

const depotIconCache = new Map<string, L.DivIcon>();

export function depotIcon(label: string): L.DivIcon {
  let icon = depotIconCache.get(label);
  if (!icon) {
    icon = L.divIcon({
      className: 'map-div-icon',
      html: `<div style="padding:2px 6px;border-radius:4px;background:var(--bg-base);border:1px solid #06B6D4;color:#22D3EE;font:600 10px Inter,sans-serif;white-space:nowrap;">■ ${label}</div>`,
      iconSize: undefined,
      iconAnchor: [40, 10],
    });
    depotIconCache.set(label, icon);
  }
  return icon;
}

export const suspendedEndIcon = L.divIcon({
  className: 'map-div-icon',
  html: '<div style="width:18px;height:18px;border-radius:999px;background:#EF4444;color:#fff;font:700 11px Inter,sans-serif;display:flex;align-items:center;justify-content:center;border:2px solid var(--map-marker-outline);">✕</div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});
