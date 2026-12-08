import math

from .geo import LatLon, haversine_mi, sample

BASE_CELL_DEG = 0.25
RADIUS_MI = 25.0
MAX_CELLS = 500
MILES_PER_DEG_LAT = 69.0


def build_cells(routes: list[list[LatLon]]) -> tuple[float, list[LatLon]]:
    """Centres of grid cells within RADIUS_MI of any route.

    The grid doubles its cell size until the count fits MAX_CELLS, which keeps
    the weather request for a coast-to-coast trip within one batch budget.
    """
    # Points 5 miles apart put every spot on a route within 2.5 miles of one.
    path = sorted({p for points in routes for _, p in sample(points, 5)})
    cell_deg = BASE_CELL_DEG
    while True:
        cells = _cells_near(path, cell_deg)
        if len(cells) <= MAX_CELLS:
            return cell_deg, cells
        cell_deg *= 2


def _cells_near(path: list[LatLon], cell_deg: float) -> list[LatLon]:
    pad_lat = RADIUS_MI / MILES_PER_DEG_LAT
    max_abs_lat = min(max(abs(lat) for lat, _ in path) + pad_lat, 89.0)
    pad_lon = pad_lat / math.cos(math.radians(max_abs_lat))

    def index_range(low: float, high: float) -> range:
        return range(math.floor(low / cell_deg), math.floor(high / cell_deg) + 1)

    lats = index_range(min(p[0] for p in path) - pad_lat, max(p[0] for p in path) + pad_lat)
    lons = index_range(min(p[1] for p in path) - pad_lon, max(p[1] for p in path) + pad_lon)
    cells = []
    for i in lats:
        for j in lons:
            centre = ((i + 0.5) * cell_deg, (j + 0.5) * cell_deg)
            if any(
                abs(centre[0] - lat) <= pad_lat
                and abs(centre[1] - lon) <= pad_lon
                and haversine_mi(centre, (lat, lon)) <= RADIUS_MI
                for lat, lon in path
            ):
                cells.append(centre)
    return cells
