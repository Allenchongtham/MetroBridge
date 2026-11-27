import L from 'leaflet';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, ZoomControl } from 'react-leaflet';
import { ToastStack } from '@/components/common/ToastStack';
import { DEPOTS, STATION_BY_ID, STATIONS } from '@/data/network/networkData';
import type { StationId } from '@/types/contracts';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { BusLayer } from './layers/BusLayer';
import { CorridorLayer } from './layers/CorridorLayer';
import { EtaLineLayer } from './layers/EtaLineLayer';
import { DepotLayer } from './layers/DepotLayer';
import { MetroLineLayer } from './layers/MetroLineLayer';
import { ProtectedRouteLayer } from './layers/ProtectedRouteLayer';
import { StationLayer } from './layers/StationLayer';
import { MapLayerControls } from './MapLayerControls';
import { MapLegend } from './MapLegend';

const TILES = {
  dark: {
    base: 'https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    labels:
      'https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  },
  light: {
    base: 'https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    labels:
      'https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  },
};

const NETWORK_BOUNDS = L.latLngBounds([
  ...STATIONS.map((s) => [s.lat, s.lng] as [number, number]),
  ...DEPOTS.map((d) => [d.lat, d.lng] as [number, number]),
]);

/** Centre map: metro line, stations, buses, depots and protected routes. */
export function LiveMap() {
  const theme = useControlRoomStore((s) => s.ui.theme);
  const layers = useControlRoomStore((s) => s.ui.mapLayers);
  const [map, setMap] = useState<L.Map | null>(null);
  const mapFocus = useControlRoomStore((s) => s.ui.mapFocus);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const fitAll = useCallback(() => {
    map?.fitBounds(NETWORK_BOUNDS, { padding: [24, 24], maxZoom: 13 });
  }, [map]);

  // Keep Leaflet's size in sync when panels collapse or the window resizes.
  useEffect(() => {
    if (!map || !wrapperRef.current) return;
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(wrapperRef.current);
    return () => observer.disconnect();
  }, [map]);

  // "Locate on map" from the detail panels.
  useEffect(() => {
    if (!map || !mapFocus) return;
    const s = useControlRoomStore.getState();
    const target =
      mapFocus.kind === 'station'
        ? STATION_BY_ID[mapFocus.id as StationId]
        : s.buses[mapFocus.id]?.lat !== undefined
          ? { lat: s.buses[mapFocus.id].lat!, lng: s.buses[mapFocus.id].lng! }
          : undefined;
    if (!target) return;
    const zoom = Math.max(map.getZoom(), 14);
    if (prefersReducedMotion()) map.setView([target.lat, target.lng], zoom, { animate: false });
    else map.flyTo([target.lat, target.lng], zoom, { duration: 0.6 });
  }, [map, mapFocus]);

  const tiles = TILES[theme];

  return (
    <section
      ref={wrapperRef}
      className="relative flex min-w-0 flex-1 flex-col bg-base"
      aria-label="Live map"
    >
      <MapContainer
        ref={setMap}
        bounds={NETWORK_BOUNDS}
        boundsOptions={{ padding: [24, 24], maxZoom: 13 }}
        zoomControl={false}
        className="z-10 min-h-[300px] w-full flex-1"
        preferCanvas={false}
      >
        <TileLayer
          key={`${theme}-base`}
          url={tiles.base}
          maxZoom={16}
          attribution="Tiles © Esri — Esri, HERE, Garmin, OSM"
        />
        <TileLayer key={`${theme}-labels`} url={tiles.labels} maxZoom={16} />
        <ZoomControl position="bottomright" />
        {layers.protectedRoutes && <ProtectedRouteLayer />}
        <MetroLineLayer />
        {layers.corridors && <CorridorLayer />}
        {layers.etaLines && <EtaLineLayer />}
        {layers.depots && <DepotLayer />}
        <StationLayer />
        <BusLayer />
      </MapContainer>
      <MapLayerControls onFit={fitAll} />
      <MapLegend />
      <ToastStack />
    </section>
  );
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
