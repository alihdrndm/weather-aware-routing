import math
from collections.abc import Sequence

from .geo import LatLon, haversine_mi, sample

BASE_CELL_DEG = 0.25
RADIUS_MI = 25.0
MAX_CELLS = 500
MILES_PER_DEG_LAT = 69.0


def build_cells(
    routes: list[list[LatLon]], checkpoints: Sequence[LatLon] = ()
) -> tuple[float, list[LatLon]]:
    """Centres of grid cells within RADIUS_MI of any route, plus each checkpoint's cell.

    The grid is the plan's only weather source, so every checkpoint's cell is in it
    even when a coarse cell's centre sits beyond the radius. The grid doubles its
    cell size until the count fits MAX_CELLS, which keeps one plan's weather
    request under the free tier's per-minute limit.
    """
    # Points 5 miles apart put every spot on a route within 2.5 miles of one.
    path = sorted({p for points in routes for _, p in sample(points, 5)})
    cell_deg = BASE_CELL_DEG
    while True:
        cells = _cells_near(path, cell_deg) | {cell_of(p, cell_deg) for p in checkpoints}
        if len(cells) <= MAX_CELLS:
            # Row by row, west to east, as the response has always listed them.
            return cell_deg, sorted(cells)
        cell_deg *= 2


def cell_of(point: LatLon, cell_deg: float) -> LatLon:
    """Centre of the grid cell that contains `point`."""
    return _centre(math.floor(point[0] / cell_deg), math.floor(point[1] / cell_deg), cell_deg)


def _centre(i: int, j: int, cell_deg: float) -> LatLon:
    return ((i + 0.5) * cell_deg, (j + 0.5) * cell_deg)


def _cells_near(path: list[LatLon], cell_deg: float) -> set[LatLon]:
    pad_lat = RADIUS_MI / MILES_PER_DEG_LAT
    max_abs_lat = min(max(abs(lat) for lat, _ in path) + pad_lat, 89.0)
    pad_lon = pad_lat / math.cos(math.radians(max_abs_lat))

    # Visit only the cells around each path point, not the whole bounding box.
    reach_i = math.ceil(pad_lat / cell_deg) + 1
    reach_j = math.ceil(pad_lon / cell_deg) + 1
    cells = set()
    for lat, lon in path:
        i0, j0 = math.floor(lat / cell_deg), math.floor(lon / cell_deg)
        for i in range(i0 - reach_i, i0 + reach_i + 1):
            for j in range(j0 - reach_j, j0 + reach_j + 1):
                centre = _centre(i, j, cell_deg)
                if (
                    centre not in cells
                    and abs(centre[0] - lat) <= pad_lat
                    and abs(centre[1] - lon) <= pad_lon
                    and haversine_mi(centre, (lat, lon)) <= RADIUS_MI
                ):
                    cells.add(centre)
    return cells
