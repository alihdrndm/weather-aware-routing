import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from itertools import pairwise

import httpx
from django.conf import settings

from ..geo import LatLon
from . import ProviderError

URL = "https://api.tomtom.com/routing/1/calculateRoute/{locations}/json"
# Most US states cap trucks at 65-70 mph; without a cap TomTom plans at car speeds.
TRUCK_MAX_SPEED_KMH = 105
MAX_VIA = 3
# A road under this share of the route is a connector, not one a driver would name.
MIN_VIA_SHARE = 0.05


@dataclass(frozen=True)
class Route:
    points: list[LatLon]
    distance_m: float
    duration_s: int
    # (metres from the start, seconds from departure) pairs, increasing.
    progress: list[tuple[float, float]]
    # Main road numbers, longest driven first, such as ["I-80", "I-76"].
    via: list[str]


def calculate(
    locations: list[LatLon], departure: datetime, gross_kg: int, alternatives: int
) -> list[Route]:
    """Truck routes through `locations`, fastest first; never empty."""
    if not settings.TOMTOM_API_KEY:
        raise ProviderError("Routing is not configured on the server.")
    # TomTom rejects a departure in the past, and the API accepts plans that left
    # up to five minutes ago.
    leaves_soon = departure <= datetime.now(UTC) + timedelta(minutes=1)
    depart_at = "now" if leaves_soon else departure.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    params = {
        "key": settings.TOMTOM_API_KEY,
        "travelMode": "truck",
        "vehicleCommercial": "true",
        "vehicleWeight": gross_kg,
        "vehicleMaxSpeed": TRUCK_MAX_SPEED_KMH,
        "routeType": "fastest",
        "traffic": "false",
        "departAt": depart_at,
        "instructionsType": "coded",
    }
    if alternatives:
        params["maxAlternatives"] = alternatives
    path = ":".join(f"{lat:.6f},{lon:.6f}" for lat, lon in locations)
    try:
        response = httpx.get(URL.format(locations=path), params=params, timeout=20)
    except httpx.HTTPError as error:
        raise ProviderError("The routing service did not respond.") from error
    if response.status_code != 200:
        raise ProviderError(f"The routing service failed: {_error_message(response)}")
    try:
        routes = [_parse_route(route) for route in response.json()["routes"]]
    except (KeyError, TypeError, ValueError) as error:
        raise ProviderError("The routing service sent a reply we could not read.") from error
    if not routes:
        raise ProviderError("The routing service found no truck route.")
    return routes


def _parse_route(data: dict) -> Route:
    summary = data["summary"]
    distance_m = summary["lengthInMeters"]
    duration_s = summary["travelTimeInSeconds"]
    points = [(p["latitude"], p["longitude"]) for leg in data["legs"] for p in leg["points"]]
    instructions = data.get("guidance", {}).get("instructions", [])
    timed = sorted(
        (i["routeOffsetInMeters"], i["travelTimeInSeconds"])
        for i in instructions
        if "routeOffsetInMeters" in i and "travelTimeInSeconds" in i
    )
    # Without guidance the ETA falls back to a constant speed over the distance.
    progress = [(0.0, 0.0), *timed, (distance_m, duration_s)]
    return Route(points, distance_m, duration_s, progress, main_roads(instructions, distance_m))


def main_roads(instructions: list[dict], distance_m: float) -> list[str]:
    """Up to three road numbers the route drives longest on, Interstates and US routes first."""
    metres: dict[str, float] = defaultdict(float)
    # An instruction's road numbers name the road driven until the next instruction.
    for here, after in pairwise(instructions):
        driven = after["routeOffsetInMeters"] - here["routeOffsetInMeters"]
        # "I-80 W" and "I-80 E" are the same road; set() dedupes once the direction goes.
        for number in {re.sub(r" [NSEW]$", "", n) for n in here.get("roadNumbers") or []}:
            metres[number] += driven
    main = [n for n in metres if metres[n] >= MIN_VIA_SHARE * distance_m]
    major = [n for n in main if n.startswith(("I-", "US-"))]
    return sorted(major or main, key=metres.__getitem__, reverse=True)[:MAX_VIA]


def _error_message(response: httpx.Response) -> str:
    try:
        body = response.json()
        detail = body.get("detailedError") or body.get("error") or {}
        return detail.get("message") or detail.get("description") or f"HTTP {response.status_code}"
    except (AttributeError, ValueError):
        return f"HTTP {response.status_code}"
