from dataclasses import dataclass
from datetime import datetime
from itertools import batched

import httpx
from django.core.cache import cache

from ..geo import LatLon, interpolate
from ..risk import Conditions
from . import ProviderError

URL = "https://api.open-meteo.com/v1/forecast"
# Open-Meteo counts `showers` (convective rain) apart from `rain`; the truck sees both.
HOURLY = ("wind_speed_10m", "wind_gusts_10m", "rain", "showers", "snowfall")
SNAP_DEG = 0.05
BATCH_SIZE = 100
CACHE_SECONDS = 30 * 60


@dataclass(frozen=True)
class Forecast:
    times: list[int]
    wind_mph: list[float]
    gust_mph: list[float]
    rain_in_hr: list[float]
    snow_in_hr: list[float]

    def at(self, timestamp: float) -> Conditions:
        """Conditions at a moment, interpolated linearly between hourly values."""

        def value(series: list[float]) -> float:
            return interpolate(self.times, series, timestamp)

        return Conditions(
            wind_mph=value(self.wind_mph),
            gust_mph=value(self.gust_mph),
            rain_in_hr=value(self.rain_in_hr),
            snow_in_hr=value(self.snow_in_hr),
        )


def fetch_forecasts(locations: list[LatLon], start: datetime, end: datetime) -> list[Forecast]:
    """Hourly forecasts from `start` to `end` (UTC, whole hours) for each location, in order.

    Locations snap to a 0.05 degree grid, finer than the forecast model itself, so
    nearby checkpoints and repeat plans share one cached forecast.
    """
    hours = (start.strftime("%Y-%m-%dT%H:00"), end.strftime("%Y-%m-%dT%H:00"))
    snapped = [_snap(p) for p in locations]
    keys = {p: f"openmeteo:{p[0]:.2f},{p[1]:.2f}:{hours[0]}:{hours[1]}" for p in snapped}
    found = cache.get_many(keys.values())
    missing = [p for p, key in keys.items() if key not in found]
    for chunk in batched(missing, BATCH_SIZE):
        fresh = dict(zip((keys[p] for p in chunk), _request(chunk, hours), strict=True))
        cache.set_many(fresh, CACHE_SECONDS)
        found.update(fresh)
    return [found[keys[p]] for p in snapped]


def _snap(point: LatLon) -> LatLon:
    return (round(point[0] / SNAP_DEG) * SNAP_DEG, round(point[1] / SNAP_DEG) * SNAP_DEG)


def _request(locations: tuple[LatLon, ...], hours: tuple[str, str]) -> list[Forecast]:
    params = {
        "latitude": ",".join(f"{lat:.2f}" for lat, _ in locations),
        "longitude": ",".join(f"{lon:.2f}" for _, lon in locations),
        "hourly": ",".join(HOURLY),
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timezone": "GMT",
        "timeformat": "unixtime",
        "start_hour": hours[0],
        "end_hour": hours[1],
    }
    try:
        response = httpx.get(URL, params=params, timeout=30)
    except httpx.HTTPError as error:
        raise ProviderError("The weather service did not respond.") from error
    if response.status_code != 200:
        reason = response.json().get("reason") if _is_json(response) else None
        raise ProviderError(f"The weather service failed: {reason or response.status_code}")
    body = response.json()
    # One location comes back as an object, several as a list in request order.
    items = body if isinstance(body, list) else [body]
    if len(items) != len(locations):
        raise ProviderError("The weather service returned the wrong number of locations.")
    return [_parse(item["hourly"]) for item in items]


def _parse(hourly: dict) -> Forecast:
    series = {name: hourly[name] for name in ("time", *HOURLY)}
    if any(value is None for values in series.values() for value in values):
        raise ProviderError("The weather forecast does not cover the whole trip.")
    return Forecast(
        times=series["time"],
        wind_mph=series["wind_speed_10m"],
        gust_mph=series["wind_gusts_10m"],
        rain_in_hr=[r + s for r, s in zip(series["rain"], series["showers"], strict=True)],
        # Hourly totals in inches are already inches per hour.
        snow_in_hr=series["snowfall"],
    )


def _is_json(response: httpx.Response) -> bool:
    return response.headers.get("content-type", "").startswith("application/json")
