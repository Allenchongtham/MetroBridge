/**
 * Static network reference data (stations, depots, regular bus routes).
 * Used by the UI in both mock and live modes. All coordinates are approximate (simulation only).
 */
import type { StationId } from '@/types/contracts';
import stationsJson from './stations.json';
import depotsJson from './depots.json';
import busRoutesJson from './busRoutes.json';

export type LatLngTuple = [number, number];

export interface StationInfo {
  id: StationId;
  name: string;
  nameKn: string;
  lat: number;
  lng: number;
  /** Comfortable crowd capacity, used for the crowding gauge. */
  capacity: number;
}

export interface DepotInfo {
  id: string;
  name: string;
  lat: number;
  lng: number;
  spares: number;
}

export interface BusRouteInfo {
  id: string;
  name: string;
  loadPct: number;
  protected: boolean;
  path: LatLngTuple[];
}

export const METRO_LINE_NAME = 'Purple Line';

/** Stations in line order (west → east). */
export const STATIONS = stationsJson as StationInfo[];
export const DEPOTS = depotsJson as DepotInfo[];
export const BUS_ROUTES = busRoutesJson as BusRouteInfo[];

export const STATION_BY_ID = Object.fromEntries(STATIONS.map((s) => [s.id, s])) as Record<
  StationId,
  StationInfo
>;
export const DEPOT_BY_ID: Record<string, DepotInfo> = Object.fromEntries(
  DEPOTS.map((d) => [d.id, d]),
);
export const BUS_ROUTE_BY_ID: Record<string, BusRouteInfo> = Object.fromEntries(
  BUS_ROUTES.map((r) => [r.id, r]),
);

export const PROTECTED_ROUTES = BUS_ROUTES.filter((r) => r.protected);

export function stationName(id: string): string {
  return STATION_BY_ID[id as StationId]?.name ?? id;
}

export function stationIndex(id: StationId): number {
  return STATIONS.findIndex((s) => s.id === id);
}

/** Route info from a route ID ("201") or display name ("Route 201"), as sent by `bus-pool`. */
export function findBusRoute(idOrName: string | undefined): BusRouteInfo | undefined {
  if (!idOrName) return undefined;
  return BUS_ROUTE_BY_ID[idOrName] ?? BUS_ROUTES.find((r) => r.name === idOrName);
}

/** "Route 201" whether given "201" or "Route 201". */
export function routeLabel(idOrName: string): string {
  return (
    findBusRoute(idOrName)?.name ?? (/^route\b/i.test(idOrName) ? idOrName : `Route ${idOrName}`)
  );
}
