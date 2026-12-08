import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from django.core.cache import cache

from . import corridor, geo
from .geo import LatLon
from .providers import openmeteo, tomtom
from .providers.tomtom import Route
from .recommend import RiskSummary, rank, recommendation_reason, summarize
from .risk import assess

CORRIDOR_HOURS = 49
PLAN_CACHE_SECONDS = 10 * 60
ROUTE_LABELS = "ABC"


@dataclass(frozen=True)
class _ScoredRoute:
    index: int
    route: Route
    checkpoints: list[dict]
    summary: RiskSummary


def plan_trip(
    origin: LatLon, destination: LatLon, departure: datetime, load_lb: int, interval_mi: int
) -> dict:
    key = (
        "plan:"
        + hashlib.sha256(
            json.dumps([origin, destination, departure.isoformat(), load_lb, interval_mi]).encode()
        ).hexdigest()
    )
    plan = cache.get(key)
    if plan is None:
        plan = _plan(origin, destination, departure, load_lb, interval_mi)
        cache.set(key, plan, PLAN_CACHE_SECONDS)
    return plan


def _plan(
    origin: LatLon, destination: LatLon, departure: datetime, load_lb: int, interval_mi: int
) -> dict:
    routes = tomtom.fetch_routes(origin, destination, departure, load_lb)
    start = departure.timestamp()

    sampled = []
    for route in routes:
        samples = geo.sample(route.points, interval_mi)
        # Both ends can snap to the same road point, leaving a zero-length route.
        length_mi = samples[-1][0] or 1.0
        offsets, seconds = zip(*route.progress, strict=True)
        # Our miles come from the polyline and TomTom's offsets from its own
        # measure, so match them by share of the route rather than by distance.
        etas = [
            start + geo.interpolate(offsets, seconds, mile / length_mi * route.distance_m)
            for mile, _ in samples
        ]
        sampled.append((samples, etas))

    cell_deg, cells = corridor.build_cells([route.points for route in routes])
    checkpoints = [point for samples, _ in sampled for _, point in samples]
    last_eta = max(etas[-1] for _, etas in sampled)
    forecasts = openmeteo.fetch_forecasts(
        checkpoints + cells,
        _floor_hour(departure),
        # One hour past the last moment needed, so it falls between two forecast hours.
        _floor_hour(max(departure + timedelta(hours=CORRIDOR_HOURS), _utc(last_eta)))
        + timedelta(hours=1),
    )
    checkpoint_forecasts = iter(forecasts[: len(checkpoints)])
    cell_forecasts = forecasts[len(checkpoints) :]

    scored = []
    for index, (route, (samples, etas)) in enumerate(zip(routes, sampled, strict=True)):
        rows, levels = [], []
        for (mile, (lat, lon)), eta in zip(samples, etas, strict=True):
            conditions = next(checkpoint_forecasts).at(eta)
            level, reason = assess(conditions, load_lb)
            levels.append(level)
            rows.append(
                {
                    "mile": round(mile, 1),
                    "lat": round(lat, 5),
                    "lon": round(lon, 5),
                    "eta": _utc(round(eta)),
                    "wind_mph": round(conditions.wind_mph, 1),
                    "gust_mph": round(conditions.gust_mph, 1),
                    "rain_in_hr": round(conditions.rain_in_hr, 3),
                    "snow_in_hr": round(conditions.snow_in_hr, 3),
                    "level": int(level),
                    "reason": reason,
                }
            )
        summary = summarize(levels, geo.segment_mi([mile for mile, _ in samples]), route.duration_s)
        scored.append(_ScoredRoute(index, route, rows, summary))

    ranked = [scored[i] for i in rank([s.summary for s in scored])]
    best = ranked[0]
    runner_up = ranked[1].summary if len(ranked) > 1 else None

    return {
        "departure_at": departure,
        "routes": [
            {
                "id": f"r{s.index + 1}",
                "label": f"Route {ROUTE_LABELS[s.index]}",
                "polyline": [[lon, lat] for lat, lon in s.route.points],
                "distance_mi": round(s.route.distance_m / 1609.344, 1),
                "duration_s": s.route.duration_s,
                "via": s.route.via,
                "checkpoints": s.checkpoints,
                "miles_by_level": [round(miles, 1) for miles in s.summary.miles_by_level],
                "avg_level": round(s.summary.avg_level, 2),
                "rank": position + 1,
                "not_advised": s.summary.not_advised,
            }
            for position, s in enumerate(ranked)
        ],
        "recommended_id": f"r{best.index + 1}",
        "recommendation_reason": recommendation_reason(best.summary, runner_up),
        "corridor": {
            "cell_deg": cell_deg,
            "hours": CORRIDOR_HOURS,
            "cells": [[lon, lat] for lat, lon in cells],
            "levels": [
                int(assess(forecast.at(start + hour * 3600), load_lb).level)
                for forecast in cell_forecasts
                for hour in range(CORRIDOR_HOURS)
            ],
        },
    }


def _utc(timestamp: float) -> datetime:
    return datetime.fromtimestamp(timestamp, UTC)


def _floor_hour(moment: datetime) -> datetime:
    return moment.astimezone(UTC).replace(minute=0, second=0, microsecond=0)
