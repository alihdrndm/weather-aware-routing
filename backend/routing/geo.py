import math
from bisect import bisect_right
from collections.abc import Sequence
from itertools import accumulate, pairwise

type LatLon = tuple[float, float]

EARTH_RADIUS_MI = 3958.8


def haversine_mi(a: LatLon, b: LatLon) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_MI * math.asin(math.sqrt(h))


def cumulative_mi(points: list[LatLon]) -> list[float]:
    return [0.0, *accumulate(haversine_mi(a, b) for a, b in pairwise(points))]


def interpolate(xs: Sequence[float], ys: Sequence[float], x: float) -> float:
    """Piecewise-linear y at x, clamped to the first and last known points."""
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = bisect_right(xs, x)
    x0, x1, y0, y1 = xs[i - 1], xs[i], ys[i - 1], ys[i]
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0)


def sample(points: list[LatLon], interval_mi: float) -> list[tuple[float, LatLon]]:
    """Points every `interval_mi` along the line, plus the origin and the destination."""
    cumulative = cumulative_mi(points)
    total = cumulative[-1]
    # The tolerance stops float noise from adding a mark on top of the destination.
    count = math.ceil((total - 1e-6) / interval_mi)
    miles = [k * interval_mi for k in range(count)] + [total]
    return [(mile, _point_at(points, cumulative, mile)) for mile in miles]


def _point_at(points: list[LatLon], cumulative: list[float], mile: float) -> LatLon:
    i = min(bisect_right(cumulative, mile), len(points) - 1)
    if i == 0 or cumulative[i] == cumulative[i - 1]:
        return points[i]
    t = (mile - cumulative[i - 1]) / (cumulative[i] - cumulative[i - 1])
    (lat0, lon0), (lat1, lon1) = points[i - 1], points[i]
    return (lat0 + (lat1 - lat0) * t, lon0 + (lon1 - lon0) * t)


def segment_mi(miles: list[float]) -> list[float]:
    """Miles each checkpoint stands for: half the gap to each neighbour.

    The ends get half a gap too, so weather at the destination still counts
    and the total equals the route length.
    """
    if len(miles) < 2:
        return [0.0] * len(miles)
    gaps = [b - a for a, b in pairwise(miles)]
    return [(before + after) / 2 for before, after in zip([0.0, *gaps], [*gaps, 0.0], strict=True)]


def offset_midpoint(a: LatLon, b: LatLon, fraction: float) -> LatLon:
    """Midpoint of a-b moved sideways by `fraction` of the a-b length (positive is left)."""
    scale = math.cos(math.radians((a[0] + b[0]) / 2))
    dy, dx = b[0] - a[0], (b[1] - a[1]) * scale
    mid_lat, mid_lon = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    return (mid_lat + dx * fraction, mid_lon - dy * fraction / scale)


OVERLAP_CELL_DEG = 0.02


def overlap_fraction(candidate: list[LatLon], existing: list[LatLon]) -> float:
    """Share of the candidate's length that runs within about a mile of `existing`."""
    near = {
        (lat + dlat, lon + dlon)
        for lat, lon in map(_overlap_cell, (p for _, p in sample(existing, 0.5)))
        for dlat in (-1, 0, 1)
        for dlon in (-1, 0, 1)
    }
    cells = [_overlap_cell(p) for _, p in sample(candidate, 0.5)]
    return sum(cell in near for cell in cells) / len(cells)


def _overlap_cell(point: LatLon) -> tuple[int, int]:
    return (round(point[0] / OVERLAP_CELL_DEG), round(point[1] / OVERLAP_CELL_DEG))
