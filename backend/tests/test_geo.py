import pytest

from routing.geo import (
    cumulative_mi,
    haversine_mi,
    interpolate,
    offset_midpoint,
    overlap_fraction,
    sample,
    segment_mi,
)

# One degree of latitude along a meridian, split into uneven pieces.
MERIDIAN = [(0.0, 0.0), (0.1, 0.0), (0.5, 0.0), (0.5, 0.0), (1.0, 0.0)]
DEGREE_MI = haversine_mi((0.0, 0.0), (1.0, 0.0))


def test_haversine_matches_a_known_distance():
    chicago, denver = (41.8781, -87.6298), (39.7392, -104.9903)
    assert haversine_mi(chicago, denver) == pytest.approx(920, abs=5)


def test_cumulative_miles_ignore_repeated_points():
    assert cumulative_mi(MERIDIAN)[-1] == pytest.approx(DEGREE_MI)


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_sample_starts_at_origin_and_ends_at_destination(interval):
    samples = sample(MERIDIAN, interval)
    miles = [mile for mile, _ in samples]

    assert samples[0] == (0.0, (0.0, 0.0))
    assert miles[-1] == pytest.approx(DEGREE_MI)
    assert samples[-1][1] == pytest.approx((1.0, 0.0))
    assert miles[1:-1] == pytest.approx([interval * k for k in range(1, len(miles) - 1)])
    assert len(miles) == int(DEGREE_MI // interval) + 2


def test_sample_places_points_on_the_line():
    mile, (lat, lon) = sample(MERIDIAN, 10)[1]
    assert lat == pytest.approx(10 / DEGREE_MI)
    assert lon == 0.0


def test_sample_does_not_repeat_a_destination_on_an_interval_mark():
    line = [(0.0, 0.0), (0.0, 0.0), (20 / DEGREE_MI, 0.0)]
    assert [round(mile, 6) for mile, _ in sample(line, 10)] == [0, 10, 20]


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_segment_miles_sum_to_route_length(interval):
    miles = [mile for mile, _ in sample(MERIDIAN, interval)]
    assert sum(segment_mi(miles)) == pytest.approx(DEGREE_MI)


def test_each_checkpoint_covers_half_the_gap_to_each_neighbour():
    assert segment_mi([0, 10, 20, 25]) == [5, 10, 7.5, 2.5]
    assert segment_mi([0]) == [0]


def test_interpolate_between_and_beyond_the_known_points():
    offsets, seconds = [0, 1000, 3000], [0, 60, 300]
    assert interpolate(offsets, seconds, 500) == 30
    assert interpolate(offsets, seconds, 2000) == 180
    assert interpolate(offsets, seconds, 3000) == 300
    assert interpolate(offsets, seconds, -5) == 0
    assert interpolate(offsets, seconds, 9999) == 300


def test_offset_midpoint_sits_beside_the_straight_line():
    a, b = (0.0, 0.0), (0.0, 10.0)
    left, right = offset_midpoint(a, b, 0.12), offset_midpoint(a, b, -0.12)
    assert left[1] == pytest.approx(5) and right[1] == pytest.approx(5)
    assert left[0] == pytest.approx(1.2) and right[0] == pytest.approx(-1.2)


def test_overlap_fraction():
    straight = [(0.0, 0.0), (1.0, 0.0)]
    parallel_far = [(0.0, 0.5), (1.0, 0.5)]
    half_shared = [(0.0, 0.0), (0.5, 0.0), (0.5, 0.5)]

    assert overlap_fraction(straight, straight) == 1.0
    assert overlap_fraction(parallel_far, straight) == 0.0
    assert overlap_fraction(half_shared, straight) == pytest.approx(0.5, abs=0.1)
