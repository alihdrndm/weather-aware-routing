from routing.providers.tomtom import main_roads


def step(offset_m, *numbers):
    return {"routeOffsetInMeters": offset_m, "roadNumbers": list(numbers) or None}


def test_main_roads_rank_interstates_and_us_routes_by_distance_driven():
    instructions = [
        step(0),  # A city street with no number.
        step(1_000, "I-290 W"),
        step(20_000, "I-88 W"),
        step(200_000, "I-80 W", "US-6 W"),  # Concurrent numbers both count.
        step(800_000, "NE-2"),  # A long state road loses to the major roads.
        step(900_000, "I-80 W"),  # Same road again, deduped across the gap.
        step(1_000_000, "I-76 W"),
        step(1_050_000, "I-80 E"),  # Direction does not split a road.
        step(1_060_000),
    ]

    assert main_roads(instructions, 1_060_000) == ["I-80", "US-6", "I-88"]


def test_main_roads_drop_short_connectors_and_fall_back_to_other_roads():
    instructions = [step(0, "I-55 S"), step(1_000, "CO-14"), step(50_000, "CO-14"), step(60_000)]

    assert main_roads(instructions, 60_000) == ["CO-14"]


def test_main_roads_are_empty_without_road_numbers():
    assert main_roads([step(0), step(10_000)], 10_000) == []
    assert main_roads([], 10_000) == []
