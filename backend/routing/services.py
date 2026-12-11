import logging
import string
from dataclasses import asdict, dataclass, replace
from datetime import UTC, datetime, timedelta
from urllib.parse import quote

from django.core.cache import cache

from . import corridor, geo
from .geo import LatLon
from .providers import ProviderError, openmeteo, tomtom
from .providers.openmeteo import Forecast
from .providers.tomtom import Route
from .recommend import RiskSummary, rank, recommendation_reason, summarize
from .risk import Conditions, Level, level, reason

logger = logging.getLogger(__name__)

# Corridor frames are hours 0..48 after departure, so 49 of them.
CORRIDOR_HOURS = 49
HOUR = timedelta(hours=1)
PLAN_CACHE_SECONDS = 10 * 60
PLACES_CACHE_SECONDS = 24 * 60 * 60
METRES_PER_MILE = 1609.344
KG_PER_LB = 0.45359237
# TomTom checks road weight limits against the whole vehicle, not the cargo. A sleeper
# tractor plus a 53 ft van weighs about 33,000-35,000 lb empty; we take the heavy end.
EMPTY_TRUCK_LB = 35_000
WANTED_ROUTES = 3
DETOUR_OFFSET = 0.12
MAX_OVERLAP = 0.7


@dataclass(frozen=True)
class Checkpoint:
    mile: float
    point: LatLon
    eta: float
    conditions: Conditions
    level: Level
    reason: str


@dataclass(frozen=True)
class ScoredRoute:
    route: Route
    checkpoints: list[Checkpoint]
    summary: RiskSummary


@dataclass(frozen=True)
class Scenario:
    """A what-if added to every forecast value, so the rules can be shown on a calm day."""

    wind_mph: float = 0
    rain_in_hr: float = 0
    snow_in_hr: float = 0

    def apply(self, forecast: Forecast) -> Forecast:
        def add(series: list[float], extra: float) -> list[float]:
            return [value + extra for value in series]

        return replace(
            forecast,
            wind_mph=add(forecast.wind_mph, self.wind_mph),
            gust_mph=add(forecast.gust_mph, self.wind_mph),
            rain_in_hr=add(forecast.rain_in_hr, self.rain_in_hr),
            snow_in_hr=add(forecast.snow_in_hr, self.snow_in_hr),
        )


def plan_trip(
    origin: LatLon,
    destination: LatLon,
    departure: datetime,
    load_lb: int,
    interval_mi: int,
    scenario: dict | None = None,
) -> dict:
    departure = departure.astimezone(UTC)
    what_if = Scenario(**scenario) if scenario and any(scenario.values()) else None
    extra = f":{what_if.wind_mph},{what_if.rain_in_hr},{what_if.snow_in_hr}" if what_if else ""
    key = (
        f"plan:{origin[0]},{origin[1]}:{destination[0]},{destination[1]}"
        f":{departure.isoformat()}:{load_lb}:{interval_mi}{extra}"
    )
    return cache.get_or_set(
        key,
        lambda: _plan(origin, destination, departure, load_lb, interval_mi, what_if),
        PLAN_CACHE_SECONDS,
    )


def find_places(query: str) -> list[dict]:
    # Places do not move; caching saves TomTom calls as several visitors type the same city.
    return cache.get_or_set(
        # Quoted: Django warns about cache keys with spaces.
        f"places:{quote(query.casefold())}",
        lambda: tomtom.search_places(query),
        PLACES_CACHE_SECONDS,
    )


def _plan(
    origin: LatLon,
    destination: LatLon,
    departure: datetime,
    load_lb: int,
    interval_mi: int,
    scenario: Scenario | None,
) -> dict:
    routes = _routes(origin, destination, departure, load_lb)
    samples = [geo.sample(route.points, interval_mi) for route in routes]
    checkpoints = [point for route in samples for _, point in route]
    # One weather grid serves the corridor and the checkpoints, which keeps a
    # coast-to-coast plan within the weather service's per-minute limit.
    cell_deg, cells = corridor.build_cells([route.points for route in routes], checkpoints)
    # Cover the last corridor frame and the slowest arrival, plus one hour so the
    # last moment falls between two forecast hours.
    slowest = timedelta(seconds=max(route.duration_s for route in routes))
    last = departure + max(timedelta(hours=CORRIDOR_HOURS), slowest)
    weather = openmeteo.fetch_forecasts(cells, _floor_hour(departure), _floor_hour(last) + HOUR)
    if scenario:
        # After the forecast cache, so a what-if never leaks into a real plan.
        weather = {cell: scenario.apply(forecast) for cell, forecast in weather.items()}
    checkpoint_weather = {p: weather[corridor.cell_of(p, cell_deg)] for p in checkpoints}
    start = departure.timestamp()
    scored = [
        _score(route, route_samples, checkpoint_weather, start, load_lb)
        for route, route_samples in zip(routes, samples, strict=True)
    ]

    order = rank([s.summary for s in scored])
    runner_up = scored[order[1]].summary if len(order) > 1 else None
    return {
        "departure_at": departure,
        "routes": [_route_json(i, scored[i], position) for position, i in enumerate(order, 1)],
        "recommended_id": _route_id(order[0]),
        "recommendation_reason": recommendation_reason(scored[order[0]].summary, runner_up),
        "corridor": {
            "cell_deg": cell_deg,
            "hours": CORRIDOR_HOURS,
            "cells": [[lon, lat] for lat, lon in cells],
            "levels": [
                int(level(weather[cell].at(start + hour * 3600), load_lb))
                for cell in cells
                for hour in range(CORRIDOR_HOURS)
            ],
        },
        "scenario": asdict(scenario) if scenario else None,
    }


def _routes(origin: LatLon, destination: LatLon, departure: datetime, load_lb: int) -> list[Route]:
    """Up to three distinct truck routes, fastest first as TomTom orders them."""
    gross_kg = round((EMPTY_TRUCK_LB + load_lb) * KG_PER_LB)
    routes = tomtom.calculate([origin, destination], departure, gross_kg, WANTED_ROUTES - 1)
    # TomTom often returns fewer alternatives on short trips, so push a route
    # through a point to each side of the straight line and keep it if it differs.
    for side in (1, -1):
        if len(routes) >= WANTED_ROUTES:
            break
        via = geo.offset_midpoint(origin, destination, side * DETOUR_OFFSET)
        try:
            detour = tomtom.calculate([origin, via, destination], departure, gross_kg, 0)[0]
        except ProviderError as error:
            logger.info("Detour through %s failed: %s", via, error)
            continue
        if all(geo.overlap_fraction(detour.points, r.points) <= MAX_OVERLAP for r in routes):
            routes.append(detour)
    return routes


def _score(
    route: Route,
    samples: list[tuple[float, LatLon]],
    weather: dict[LatLon, Forecast],
    start: float,
    load_lb: int,
) -> ScoredRoute:
    # Both ends can snap to the same road point, leaving a zero-length route.
    length_mi = samples[-1][0] or 1.0
    offsets, seconds = zip(*route.progress, strict=True)
    # Polyline miles run a little off TomTom's road distance, so place each
    # checkpoint by its share of the route and report road miles, which then
    # add up to the distance on the route card.
    road_miles = [mile / length_mi * route.distance_m / METRES_PER_MILE for mile, _ in samples]
    checkpoints = []
    for road_mile, (_, point) in zip(road_miles, samples, strict=True):
        eta = start + geo.interpolate(offsets, seconds, road_mile * METRES_PER_MILE)
        conditions = weather[point].at(eta)
        checkpoints.append(
            Checkpoint(
                road_mile,
                point,
                eta,
                conditions,
                level(conditions, load_lb),
                reason(conditions, load_lb),
            )
        )
    summary = summarize(
        [c.level for c in checkpoints],
        geo.segment_mi(road_miles),
        route.duration_s,
    )
    return ScoredRoute(route, checkpoints, summary)


def _route_id(index: int) -> str:
    return f"r{index + 1}"


def _route_json(index: int, scored: ScoredRoute, rank: int) -> dict:
    route, summary = scored.route, scored.summary
    return {
        "id": _route_id(index),
        "label": f"Route {string.ascii_uppercase[index]}",
        "polyline": [[lon, lat] for lat, lon in route.points],
        "distance_mi": round(route.distance_m / METRES_PER_MILE, 1),
        "duration_s": route.duration_s,
        "via": route.via,
        "checkpoints": [_checkpoint_json(c) for c in scored.checkpoints],
        "miles_by_level": [round(miles, 1) for miles in summary.miles_by_level],
        "avg_level": round(summary.avg_level, 1),
        "rank": rank,
        "not_advised": summary.not_advised,
    }


def _checkpoint_json(checkpoint: Checkpoint) -> dict:
    lat, lon = checkpoint.point
    conditions = checkpoint.conditions
    return {
        "mile": round(checkpoint.mile, 1),
        "lat": round(lat, 5),
        "lon": round(lon, 5),
        "eta": datetime.fromtimestamp(round(checkpoint.eta), UTC),
        "wind_mph": round(conditions.wind_mph, 1),
        "gust_mph": round(conditions.gust_mph, 1),
        "rain_in_hr": round(conditions.rain_in_hr, 3),
        "snow_in_hr": round(conditions.snow_in_hr, 3),
        "level": int(checkpoint.level),
        "reason": checkpoint.reason,
    }


def _floor_hour(moment: datetime) -> datetime:
    return moment.astimezone(UTC).replace(minute=0, second=0, microsecond=0)
