import copy
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
import respx
from django.core.cache import cache
from rest_framework.test import APIClient

from routing.geo import cumulative_mi

FIXTURES = Path(__file__).parent / "fixtures"
TOMTOM_URL = "https://api.tomtom.com/routing/1/calculateRoute/"
OPENMETEO_URL = "https://api.open-meteo.com/v1/forecast"


def fixture(name):
    return json.loads((FIXTURES / name).read_text())


def windy_middle(lat, lon):
    """47 mph on the straight route's middle stretch, calm everywhere else."""
    return 47.0 if abs(lat - 41.0) < 0.15 and -87.7 < lon < -87.3 else None


def openmeteo_reply(request, wind_at=windy_middle):
    """A batch response for whatever locations and hours were asked for."""
    params = request.url.params
    start, end = (
        datetime.strptime(params[name], "%Y-%m-%dT%H:%M").replace(tzinfo=UTC)
        for name in ("start_hour", "end_hour")
    )
    times = list(range(int(start.timestamp()), int(end.timestamp()) + 1, 3600))
    template = fixture("openmeteo_location.json")
    items = []
    for lat, lon in zip(
        map(float, params["latitude"].split(",")),
        map(float, params["longitude"].split(",")),
        strict=True,
    ):
        item = copy.deepcopy(template)
        item["latitude"], item["longitude"] = lat, lon
        hourly = item["hourly"]
        wind = wind_at(lat, lon)
        for name, values in list(hourly.items()):
            hourly[name] = [values[i % len(values)] for i in range(len(times))]
        hourly["time"] = times
        if wind is not None:
            hourly["wind_speed_10m"] = [wind] * len(times)
        items.append(item)
    return httpx.Response(200, json=items)


@pytest.fixture(autouse=True)
def clean_state(settings):
    settings.TOMTOM_API_KEY = "test-key"
    cache.clear()


@pytest.fixture
def departure():
    return (datetime.now(UTC) + timedelta(days=1)).replace(minute=0, second=0, microsecond=0)


@pytest.fixture
def payload(departure):
    return {
        "origin": {"lat": 41.0, "lon": -88.0, "label": "Start"},
        "destination": {"lat": 41.0, "lon": -87.0, "label": "End"},
        "departure_at": departure.isoformat().replace("+00:00", "Z"),
        "load_lb": 36_000,
        "interval_mi": 10,
    }


def post(payload):
    return APIClient().post("/api/plan", payload, format="json")


def test_health():
    response = APIClient().get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@respx.mock
def test_plan_ranks_routes_by_weather_risk(payload, departure):
    tomtom = respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    weather = respx.get(OPENMETEO_URL).mock(side_effect=openmeteo_reply)

    response = post(payload)

    assert response.status_code == 200, response.json()
    body = response.json()
    routes = {route["id"]: route for route in body["routes"]}
    assert [route["id"] for route in body["routes"]] == ["r2", "r3", "r1"]
    assert [route["rank"] for route in body["routes"]] == [1, 2, 3]
    assert body["recommended_id"] == "r2"
    assert body["recommendation_reason"] == "Shortest travel time (0h 55m vs 0h 56m)"

    straight = routes["r1"]
    assert straight["not_advised"] is True
    assert straight["miles_by_level"][4] > 0
    assert "Wind 47 mph with 36,000 lb load" in {c["reason"] for c in straight["checkpoints"]}
    assert routes["r2"]["not_advised"] is False
    assert straight["via"] == ["I-80", "US-6"]
    assert routes["r2"]["via"] == []

    request = tomtom.calls.last.request
    assert request.url.params["travelMode"] == "truck"
    assert request.url.params["vehicleWeight"] == "32205"
    assert request.url.params["maxAlternatives"] == "2"
    assert weather.called


@respx.mock
def test_checkpoints_span_the_route_with_guidance_etas(payload, departure):
    respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    respx.get(OPENMETEO_URL).mock(side_effect=openmeteo_reply)

    body = post(payload).json()
    straight = next(route for route in body["routes"] if route["id"] == "r1")
    checkpoints = straight["checkpoints"]
    length = cumulative_mi([(lat, lon) for lon, lat in straight["polyline"]])[-1]

    first, last = checkpoints[0], checkpoints[-1]
    assert (first["mile"], first["lat"], first["lon"]) == (0, 41.0, -88.0)
    assert (last["lat"], last["lon"]) == (41.0, -87.0)
    assert [c["mile"] for c in checkpoints[1:-1]] == [10.0, 20.0, 30.0, 40.0, 50.0]
    assert sum(straight["miles_by_level"]) == pytest.approx(length, abs=0.5)

    def minutes_after_departure(checkpoint):
        eta = datetime.fromisoformat(checkpoint["eta"])
        return (eta - departure).total_seconds() / 60

    # Guidance says the first half takes 30 minutes and the second half 20.
    assert minutes_after_departure(checkpoints[0]) == 0
    assert minutes_after_departure(checkpoints[1]) == pytest.approx(10 / (length / 2) * 30, abs=0.1)
    assert minutes_after_departure(checkpoints[-1]) == 50


@respx.mock
def test_corridor_has_a_level_per_cell_and_hour(payload):
    respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    respx.get(OPENMETEO_URL).mock(side_effect=openmeteo_reply)

    corridor = post(payload).json()["corridor"]

    assert corridor["cell_deg"] == 0.25
    assert corridor["hours"] == 49
    assert len(corridor["levels"]) == len(corridor["cells"]) * 49
    assert set(corridor["levels"]) == {0, 4}


@respx.mock
def test_repeat_plans_come_from_the_cache(payload):
    tomtom = respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    weather = respx.get(OPENMETEO_URL).mock(side_effect=openmeteo_reply)

    first = post(payload).json()
    second = post(payload).json()

    assert first == second
    assert tomtom.call_count == 1
    assert weather.call_count == 1


@respx.mock
def test_detours_fill_in_when_tomtom_returns_one_route(payload):
    routes = fixture("tomtom_routes.json")["routes"]
    straight, north = routes[0], routes[1]

    def tomtom_reply(request):
        via_count = request.url.path.count(":")
        if via_count == 1:
            return httpx.Response(200, json={"routes": [straight]})
        # The first detour differs from the straight route; the second repeats it.
        detours = [north, straight]
        return httpx.Response(200, json={"routes": [detours[tomtom.call_count - 2]]})

    tomtom = respx.get(url__startswith=TOMTOM_URL).mock(side_effect=tomtom_reply)
    respx.get(OPENMETEO_URL).mock(side_effect=openmeteo_reply)

    body = post(payload).json()

    assert tomtom.call_count == 3
    assert sorted(route["id"] for route in body["routes"]) == ["r1", "r2"]
    assert "maxAlternatives" not in tomtom.calls.last.request.url.params


@respx.mock
def test_routing_failure_is_a_502(payload):
    respx.get(url__startswith=TOMTOM_URL).respond(400, json=fixture("tomtom_no_route.json"))

    response = post(payload)

    assert response.status_code == 502
    assert response.json() == {
        "detail": "The routing service failed: Unable to find a route between the given locations"
    }


@respx.mock
def test_weather_failure_is_a_502(payload):
    respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    respx.get(OPENMETEO_URL).respond(
        429, json={"error": True, "reason": "Minutely API request limit exceeded"}
    )

    response = post(payload)

    assert response.status_code == 502
    assert "Minutely API request limit exceeded" in response.json()["detail"]


def test_missing_api_key_is_a_502(payload, settings):
    settings.TOMTOM_API_KEY = ""
    assert post(payload).status_code == 502


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"interval_mi": 15}, "interval_mi"),
        ({"load_lb": 0}, "load_lb"),
        ({"load_lb": 45_001}, "load_lb"),
        ({"origin": {"lat": 91, "lon": 0}}, "origin"),
        ({"destination": {"lat": 0, "lon": -181}}, "destination"),
        ({"departure_at": "2026-12-09T14:00:00"}, "departure_at"),
        ({"departure_at": "2020-01-01T00:00:00Z"}, "departure_at"),
        ({"departure_at": "2999-01-01T00:00:00Z"}, "departure_at"),
        ({"destination": {"lat": 41.0, "lon": -88.0}}, "non_field_errors"),
    ],
)
def test_invalid_requests_are_400(payload, change, field):
    response = post(payload | change)

    assert response.status_code == 400
    assert response.json()["detail"] == "Check the trip details."
    assert field in response.json()["errors"]
