from routing.corridor import MAX_CELLS, RADIUS_MI, build_cells
from routing.geo import haversine_mi, sample


def test_cells_cover_the_route_and_stay_near_it():
    route = [(40.0, -100.0), (40.0, -98.0)]
    cell_deg, cells = build_cells([route])

    path = [p for _, p in sample(route, 1)]
    assert cell_deg == 0.25
    assert all(min(haversine_mi(c, p) for p in path) <= RADIUS_MI for c in cells)
    # Rows 0.125 degrees off the line are 9 miles away; the next rows are 26 miles away.
    assert {lat for lat, _ in cells} == {39.875, 40.125}
    # Columns run from -100.375 to -97.625: the radius reaches past both ends too.
    assert len(cells) == 2 * 12


def test_cell_centres_sit_on_the_grid():
    _, cells = build_cells([[(41.8781, -87.6298), (41.6, -88.2)]])
    assert all((lat / 0.125) % 2 == 1 and (lon / 0.125) % 2 == 1 for lat, lon in cells)


def test_long_trips_coarsen_the_grid_to_stay_under_the_cap():
    coast_to_coast = [(40.7, -74.0), (39.0, -95.0), (34.0, -118.2)]
    cell_deg, cells = build_cells([coast_to_coast])

    assert cell_deg > 0.25
    assert 0 < len(cells) <= MAX_CELLS


def test_routes_share_cells():
    route = [(40.0, -100.0), (40.0, -98.0)]
    _, one = build_cells([route])
    _, two = build_cells([route, list(reversed(route))])
    assert one == two
