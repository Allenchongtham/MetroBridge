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
    const size = selected ? 12 : 9;
    const border = stale
      ? '2px dashed #9CA3AF'
      : `2px solid ${selected ? '#FFFFFF' : 'var(--map-marker-outline)'}`;
    icon = L.divIcon({
      className: 'map-div-icon bus-marker',
      html: `<div style="width:${size}px;height:${size}px;border-radius:2px;background:${stale ? '#374151' : color};border:${border};box-shadow:0 1px 2px rgba(0,0,0,.5);"></div>`,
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
      html: `<div style="display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:14px;padding:0 3px;border-radius:3px;background:${stale ? '#374151' : color};color:${stale ? '#E5E7EB' : '#0C1017'};border:${border};font:700 9px 'JetBrains Mono',monospace;letter-spacing:.02em;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.45);${selected ? 'transform:scale(1.3);' : ''}">${badge}</div>`,
      iconSize: [28, 14],
      iconAnchor: [14, 7],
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
      html: `<div style="padding:1px 5px;border-radius:3px;background:var(--bg-panel);border:1px solid var(--border-strong);color:var(--text-secondary);font:500 10px 'JetBrains Mono',monospace;letter-spacing:.04em;text-transform:uppercase;white-space:nowrap;">${label}</div>`,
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
