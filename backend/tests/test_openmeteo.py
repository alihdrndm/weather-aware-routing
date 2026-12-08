import pytest

from routing.providers.openmeteo import Forecast

H14 = 1_765_288_800  # 2025-12-09 14:00 UTC
HOUR = 3600


def forecast():
    """A downpour in the 14:00-15:00 hour only, which Open-Meteo stamps 15:00."""
    return Forecast(
        times=[H14, H14 + HOUR, H14 + 2 * HOUR],
        wind_mph=[10.0, 40.0, 10.0],
        gust_mph=[20.0, 50.0, 20.0],
        rain_in_hr=[0.0, 0.6, 0.0],
        snow_in_hr=[0.0, 0.0, 0.0],
    )


def test_precipitation_totals_belong_to_the_hour_before_their_stamp():
    assert forecast().at(H14 + HOUR / 2).rain_in_hr == pytest.approx(0.6)
    assert forecast().at(H14 + 5 * 60).rain_in_hr == pytest.approx(0.6 * 35 / 60)
    assert forecast().at(H14 + 3 * HOUR / 2).rain_in_hr == pytest.approx(0.0)


def test_wind_is_an_instant_value():
    assert forecast().at(H14 + HOUR).wind_mph == 40.0
    assert forecast().at(H14 + HOUR / 2).wind_mph == 25.0
