import pytest

from routing.risk import (
    Conditions,
    Level,
    level,
    rain_level,
    reason,
    snow_level,
    wind_level,
    wind_level_for_load,
)

L, M, H, S, N = Level


@pytest.mark.parametrize(
    ("mph", "expected"),
    [
        (0, L),
        (24.99, L),
        (25, M),
        (34.99, M),
        (35, H),
        (44.99, H),
        (45, S),
        (54.99, S),
        (55, N),
        (80, N),
    ],
)
def test_wind_bands(mph, expected):
    assert wind_level(mph) == expected


@pytest.mark.parametrize(
    ("inches", "expected"),
    [
        (0, L),
        (0.0999, L),
        (0.10, M),
        (0.2499, M),
        (0.25, H),
        (0.4999, H),
        (0.50, S),
        (1.00, S),
        (1.0001, N),
    ],
)
def test_rain_bands(inches, expected):
    assert rain_level(inches) == expected


@pytest.mark.parametrize(
    ("inches", "expected"),
    [
        (0, L),
        (0.49, L),
        (0.5, M),
        (0.99, M),
        (1.0, H),
        (1.99, H),
        (2.0, S),
        (3.0, S),
        (3.01, N),
    ],
)
def test_snow_bands(inches, expected):
    assert snow_level(inches) == expected


@pytest.mark.parametrize(
    ("mph", "load_lb", "expected"),
    [
        (55, 1, N),
        (60, 1, N),
        (45, 30_000, S),
        (45, 30_001, N),
        (54.99, 30_001, N),
        (35, 40_000, H),
        (35, 40_001, S),
        (44.99, 80_000, S),
        (34.99, 80_000, M),
    ],
)
def test_load_rules(mph, load_lb, expected):
    assert wind_level_for_load(mph, load_lb) == expected


def conditions(wind=0.0, rain=0.0, snow=0.0):
    return Conditions(wind_mph=wind, gust_mph=wind + 10, rain_in_hr=rain, snow_in_hr=snow)


def assess(conditions, load_lb):
    return level(conditions, load_lb), reason(conditions, load_lb)


def test_calm_conditions_are_low():
    assert assess(conditions(wind=18.2), 36_000) == (L, "Wind 18 mph, no precipitation")


def test_worst_condition_wins():
    result = assess(conditions(wind=30, rain=0.3, snow=0.6), 10_000)
    assert result == (H, "Rain 0.30 in/hr")


def test_reason_names_every_condition_at_the_worst_level():
    result = assess(conditions(wind=36, snow=1.2), 10_000)
    assert result == (H, "Wind 36 mph, snow 1.20 in/hr")


def test_reason_names_the_load_when_it_raises_the_level():
    assert assess(conditions(wind=47), 36_000) == (N, "Wind 47 mph with 36,000 lb load")


def test_reason_never_shows_a_value_from_a_higher_band():
    assert reason(conditions(wind=44.99), 1) == "Wind 44 mph"
    assert reason(conditions(rain=0.2499), 1) == "Rain 0.24 in/hr"
    assert reason(conditions(rain=0.29), 1) == "Rain 0.29 in/hr"


def test_reason_never_shows_a_value_from_a_lower_band():
    # Severe includes 1.00 in/hr rain and 3.0 in/hr snow, so a cut to 1.00 would read Severe.
    assert assess(conditions(rain=1.004), 1) == (N, "Rain 1.01 in/hr")
    assert assess(conditions(snow=3.004), 1) == (N, "Snow 3.01 in/hr")
    assert assess(conditions(rain=1.0), 1) == (S, "Rain 1.00 in/hr")


def test_light_precipitation_is_listed_when_low():
    assert reason(conditions(wind=10, rain=0.02), 1) == "Wind 10 mph, rain 0.02 in/hr"
