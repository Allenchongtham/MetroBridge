"""Small geometry helpers (same maths as frontend/src/lib/geo.ts)."""

import math

LatLng = tuple[float, float]
EARTH_RADIUS_KM = 6371.0


def distance_km(a: LatLng, b: LatLng) -> float:
    d_lat = math.radians(b[0] - a[0])
    d_lng = math.radians(b[1] - a[1])
    h = math.sin(d_lat / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(d_lng / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(h))


def heading_deg(a: LatLng, b: LatLng) -> float:
    """Compass heading (0 = north) from a to b."""
    la, lb = math.radians(a[0]), math.radians(b[0])
    d = math.radians(b[1] - a[1])
    y = math.sin(d) * math.cos(lb)
    x = math.cos(la) * math.sin(lb) - math.sin(la) * math.cos(lb) * math.cos(d)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def lerp(a: LatLng, b: LatLng, t: float) -> LatLng:
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
