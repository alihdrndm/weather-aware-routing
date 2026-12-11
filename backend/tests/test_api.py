import copy
import json
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest
import respx
from django.core.cache import cache
from rest_framework.test import APIClient

from routing.corridor import cell_of
from routing.geo import cumulative_mi
from routing.views import PlacesThrottle, PlanThrottle

FIXTURES = Path(__file__).parent / "fixtures"
TOMTOM_URL = "https://api.tomtom.com/routing/1/calculateRoute/"
SEARCH_URL = "https://api.tomtom.com/search/2/search/"
OPENMETEO_URL = "https://api.open-meteo.com/v1/forecast"


def fixture(name):
    return json.loads((FIXTURES / name).read_text())


def windy_middle(lat, lon):
    """47 mph in the cells of the straight route's middle stretch, calm everywhere else."""
    return 47.0 if lat == 41.125 and -87.7 < lon < -87.3 else None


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
    # The north route crosses the same windy cells as the straight one, the south
    # route stays clear. The two blocked routes have equal No Travel miles, so the
    # north one wins on average risk over its longer, mostly calm distance.
    assert [route["id"] for route in body["routes"]] == ["r3", "r2", "r1"]
    assert [route["rank"] for route in body["routes"]] == [1, 2, 3]
    assert body["recommended_id"] == "r3"
    assert body["recommendation_reason"] == "Avoids no-travel conditions (none vs some)"

    straight = routes["r1"]
    assert straight["not_advised"] is True
    assert straight["miles_by_level"][4] > 0
    assert "Wind 47 mph with 36,000 lb load" in {c["reason"] for c in straight["checkpoints"]}
    assert routes["r2"]["not_advised"] is True
    assert routes["r3"]["not_advised"] is False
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
    # Checkpoints sit every 10 polyline miles but report road miles, so the
    # last one and the risk bar both match the distance on the route card.
    road = straight["distance_mi"] / length
    assert [c["mile"] for c in checkpoints[1:-1]] == [
        pytest.approx(m * road, abs=0.1) for m in (10, 20, 30, 40, 50)
    ]
    assert last["mile"] == pytest.approx(straight["distance_mi"], abs=0.1)
    assert sum(straight["miles_by_level"]) == pytest.approx(straight["distance_mi"], abs=0.5)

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


def changing_wind(request):
    """Wind that differs by cell and by hour, from 10 to 58 mph."""
    items = openmeteo_reply(request).json()
    for item in items:
        hourly = item["hourly"]
        shift = round(item["latitude"] * 8 + item["longitude"] * 8)
        hourly["wind_speed_10m"] = [10 + 12 * ((k + shift) % 5) for k in range(len(hourly["time"]))]
    return httpx.Response(200, json=items)


@respx.mock
def test_checkpoints_read_the_corridor_cell_that_contains_them(payload, departure):
    respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    weather = respx.get(OPENMETEO_URL).mock(side_effect=changing_wind)

    body = post(payload).json()
    corridor = body["corridor"]
    hours, cell_deg = corridor["hours"], corridor["cell_deg"]
    cell_index = {(lat, lon): i for i, (lon, lat) in enumerate(corridor["cells"])}

    on_the_hour = 0
    for route in body["routes"]:
        for checkpoint in route["checkpoints"]:
            cell = cell_of((checkpoint["lat"], checkpoint["lon"]), cell_deg)
            assert cell in cell_index
            offset = (datetime.fromisoformat(checkpoint["eta"]) - departure).total_seconds()
            if offset % 3600 == 0:
                on_the_hour += 1
                level = corridor["levels"][cell_index[cell] * hours + int(offset // 3600)]
                assert checkpoint["level"] == level
    assert on_the_hour >= len(body["routes"])
    # The grid is the only thing asked for.
    asked = len(weather.calls.last.request.url.params["latitude"].split(","))
    assert asked == len(corridor["cells"])


@respx.mock
def test_repeat_plans_come_from_the_cache(payload):
    tomtom = respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    weather = respx.get(OPENMETEO_URL).mock(side_effect=openmeteo_reply)

    first = post(payload).json()
    second = post(payload).json()

    assert first == second
    assert tomtom.call_count == 1
    assert weather.call_count == 1


def calm(request):
    return openmeteo_reply(request, wind_at=lambda lat, lon: None)


@respx.mock
def test_a_what_if_scenario_runs_the_real_rules_on_boosted_weather(payload):
    respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    weather = respx.get(OPENMETEO_URL).mock(side_effect=calm)

    real = post(payload).json()
    what_if = post(payload | {"scenario": {"wind_mph": 30}}).json()

    # The fixture's calm 6-9 mph wind becomes 36-39 mph: High, everywhere.
    assert {c["level"] for r in real["routes"] for c in r["checkpoints"]} == {0}
    assert {c["level"] for r in what_if["routes"] for c in r["checkpoints"]} == {2}
    assert all(c["reason"].startswith("Wind 3") for c in what_if["routes"][0]["checkpoints"])
    assert set(what_if["corridor"]["levels"]) == {2}
    assert real["scenario"] is None
    assert what_if["scenario"] == {"wind_mph": 30.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0}
    # The what-if is applied after the forecast cache, so both plans share one fetch.
    assert weather.call_count == 1


@respx.mock
def test_a_zero_scenario_is_the_real_plan(payload):
    tomtom = respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    respx.get(OPENMETEO_URL).mock(side_effect=calm)

    real = post(payload).json()
    zero = post(payload | {"scenario": {"wind_mph": 0}}).json()

    assert zero == real
    assert tomtom.call_count == 1


@respx.mock
def test_the_same_departure_in_another_timezone_is_the_same_plan(payload, departure):
    tomtom = respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    respx.get(OPENMETEO_URL).mock(side_effect=openmeteo_reply)
    chicago = timezone(timedelta(hours=-6))

    first = post(payload).json()
    second = post(payload | {"departure_at": departure.astimezone(chicago).isoformat()}).json()

    assert first == second
    assert tomtom.call_count == 1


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


@pytest.mark.parametrize(
    "reply",
    [
        httpx.Response(200, json={"routes": []}),
        httpx.Response(200, text="<html>busy</html>"),
        httpx.Response(200, json={"routes": [{"summary": {}}]}),
    ],
)
@respx.mock
def test_malformed_routing_reply_is_a_502(payload, reply):
    respx.get(url__startswith=TOMTOM_URL).mock(return_value=reply)

    response = post(payload)

    assert response.status_code == 502
    assert response.json()["detail"]


@respx.mock
def test_an_empty_detour_is_skipped(payload):
    straight = fixture("tomtom_routes.json")["routes"][0]

    def tomtom_reply(request):
        routes = [straight] if request.url.path.count(":") == 1 else []
        return httpx.Response(200, json={"routes": routes})

    respx.get(url__startswith=TOMTOM_URL).mock(side_effect=tomtom_reply)
    respx.get(OPENMETEO_URL).mock(side_effect=openmeteo_reply)

    response = post(payload)

    assert response.status_code == 200
    assert [route["id"] for route in response.json()["routes"]] == ["r1"]


def without_hourly(request):
    count = len(request.url.params["latitude"].split(","))
    return httpx.Response(200, json=[{"latitude": 41.0}] * count)


@pytest.mark.parametrize(
    "reply",
    [
        lambda request: httpx.Response(200, text="<html>busy</html>"),
        without_hourly,
        lambda request: httpx.Response(
            500, text="{oops", headers={"content-type": "application/json"}
        ),
    ],
)
@respx.mock
def test_malformed_weather_reply_is_a_502(payload, reply):
    respx.get(url__startswith=TOMTOM_URL).respond(json=fixture("tomtom_routes.json"))
    respx.get(OPENMETEO_URL).mock(side_effect=reply)

    response = post(payload)

    assert response.status_code == 502
    assert response.json()["detail"]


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
        ({"scenario": {"wind_mph": 61}}, "scenario"),
        ({"scenario": {"rain_in_hr": -1}}, "scenario"),
    ],
)
def test_invalid_requests_are_400(payload, change, field):
    response = post(payload | change)

    assert response.status_code == 400
    assert response.json()["detail"] == "Check the trip details."
    assert field in response.json()["errors"]


def test_plans_are_limited_per_visitor(monkeypatch):
    monkeypatch.setattr(PlanThrottle, "rate", "2/min")
    client = APIClient()
    visitor = {"HTTP_TRUE_CLIENT_IP": "203.0.113.7"}

    codes = [client.post("/api/plan", {}, format="json", **visitor).status_code for _ in range(3)]
    other = client.post("/api/plan", {}, format="json", HTTP_TRUE_CLIENT_IP="198.51.100.2")

    assert codes == [400, 400, 429]
    assert other.status_code == 400


def search(query, **headers):
    return APIClient().get("/api/places", {"q": query}, **headers)


@respx.mock
def test_places_come_from_tomtom_search_with_one_entry_per_label():
    tomtom = respx.get(url__startswith=SEARCH_URL).respond(json=fixture("tomtom_search.json"))

    response = search("dallas")

    assert response.status_code == 200
    assert response.json() == [
        {"label": "Dallas, TX", "lat": 32.77822, "lon": -96.79512},
        {"label": "Dallas, GA", "lat": 33.92371, "lon": -84.84077},
        {"label": "Dallas Road, Victoria BC, Canada", "lat": 48.40776, "lon": -123.36472},
    ]
    sent = tomtom.calls.last.request.url
    assert sent.path.endswith("/dallas.json")
    assert sent.params["key"] == "test-key"
    assert sent.params["typeahead"] == "true"


@respx.mock
def test_repeat_place_searches_come_from_the_cache():
    tomtom = respx.get(url__startswith=SEARCH_URL).respond(json=fixture("tomtom_search.json"))

    search("New York")
    response = search("new york")

    assert response.status_code == 200
    assert tomtom.call_count == 1
    assert tomtom.calls.last.request.url.raw_path.startswith(b"/search/2/search/New%20York.json")


@pytest.mark.parametrize("query", ["", "  da ", "x" * 101])
def test_place_search_needs_3_to_100_characters(query):
    response = search(query)

    assert response.status_code == 400
    assert response.json() == {"detail": "Type 3 to 100 characters."}


@respx.mock
def test_place_search_failure_is_a_502():
    respx.get(url__startswith=SEARCH_URL).mock(side_effect=httpx.ConnectTimeout("slow"))

    response = search("dallas")

    assert response.status_code == 502
    assert response.json() == {"detail": "The place search did not respond."}


@respx.mock
def test_place_searches_have_their_own_limit(monkeypatch):
    monkeypatch.setattr(PlacesThrottle, "rate", "2/min")
    monkeypatch.setattr(PlanThrottle, "rate", "2/min")
    respx.get(url__startswith=SEARCH_URL).respond(json=fixture("tomtom_search.json"))
    visitor = {"HTTP_TRUE_CLIENT_IP": "203.0.113.7"}

    codes = [search(f"dallas {i}", **visitor).status_code for i in range(3)]
    plan = APIClient().post("/api/plan", {}, format="json", **visitor)

    assert codes == [200, 200, 429]
    assert plan.status_code == 400
