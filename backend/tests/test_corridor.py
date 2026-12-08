import math

from routing.corridor import MAX_CELLS, RADIUS_MI, build_cells, cell_of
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


def test_cells_are_every_grid_cell_within_the_radius_in_row_order():
    routes = [[(41.88, -87.63), (41.2, -96.0)], [(47.6, -122.3), (45.5, -122.7)]]
    cell_deg, cells = build_cells(routes)

    # The slow way: every cell of a box with a wide margin against every path point.
    path = [p for points in routes for _, p in sample(points, 5)]

    def indexes(values):
        return range(
            math.floor((min(values) - 2) / cell_deg), math.ceil((max(values) + 2) / cell_deg)
        )

    centres = (
        ((i + 0.5) * cell_deg, (j + 0.5) * cell_deg)
        for i in indexes([lat for lat, _ in path])
        for j in indexes([lon for _, lon in path])
    )
    expected = [c for c in centres if any(haversine_mi(c, p) <= RADIUS_MI for p in path)]
    assert cells == expected


def test_a_checkpoint_cell_joins_the_grid_even_beyond_the_radius():
    route = [(40.0, -100.0), (40.0, -98.0)]
    far = (42.01, -99.01)  # About 140 miles north of the road.
    _, alone = build_cells([route])
    cell_deg, cells = build_cells([route], [far])

    assert cell_of(far, cell_deg) == (42.125, -99.125)
    assert cell_of(far, cell_deg) not in alone
    assert cells == sorted([*alone, cell_of(far, cell_deg)])


def test_cell_of_finds_the_cell_containing_a_point():
    assert cell_of((40.01, -98.99), 0.25) == (40.125, -98.875)
    assert cell_of((40.0, -99.0), 0.5) == (40.25, -98.75)
    assert cell_of((-0.1, -0.1), 0.25) == (-0.125, -0.125)


def test_long_trips_coarsen_the_grid_to_stay_under_the_cap():
    coast_to_coast = [(40.7, -74.0), (39.0, -95.0), (34.0, -118.2)]
    checkpoints = [p for _, p in sample(coast_to_coast, 10)]
    cell_deg, cells = build_cells([coast_to_coast], checkpoints)

    assert cell_deg > 0.25
    assert 0 < len(cells) <= MAX_CELLS
    assert {cell_of(p, cell_deg) for p in checkpoints} <= set(cells)


def test_routes_share_cells():
    route = [(40.0, -100.0), (40.0, -98.0)]
    _, one = build_cells([route])
    _, two = build_cells([route, list(reversed(route))])
    assert one == two
