import pytest

from routing.recommend import RiskSummary, rank, recommendation_reason, summarize
from routing.risk import Level

L, M, H, S, N = Level


def summary(low=0.0, moderate=0.0, high=0.0, severe=0.0, no_travel=0.0, avg=None, hours=10):
    miles = (low, moderate, high, severe, no_travel)
    if avg is None:
        avg = sum(level * m for level, m in enumerate(miles)) / sum(miles)
    return RiskSummary(miles_by_level=miles, avg_level=avg, duration_s=hours * 3600)


def test_summarize_weights_levels_by_miles():
    result = summarize([L, H, H, N], [10, 20, 5, 5], duration_s=3600)
    assert result.miles_by_level == (10, 0, 25, 0, 5)
    assert result.avg_level == pytest.approx((2 * 25 + 4 * 5) / 40)
    assert result.not_advised


def test_summarize_a_clear_route():
    result = summarize([L, M], [5, 5], duration_s=60)
    assert result.avg_level == 0.5
    assert not result.not_advised


@pytest.mark.parametrize(
    ("better", "worse", "reason"),
    [
        (
            summary(low=100, severe=50),
            summary(low=100, no_travel=10),
            "Avoids no-travel conditions (none vs some)",
        ),
        (
            summary(low=100, no_travel=4),
            summary(low=100, no_travel=10),
            "Fewest no-travel miles (4 vs 10)",
        ),
        (summary(low=100, high=90), summary(low=100, severe=42), "Fewest severe miles (0 vs 42)"),
        (
            summary(low=100, high=71),
            summary(low=100, high=140),
            "Fewest high-risk miles (71 vs 140)",
        ),
        (
            summary(low=90, moderate=10),
            summary(low=50, moderate=50),
            "Lowest average risk (0.1 vs 0.5)",
        ),
        (
            summary(low=100, hours=9),
            summary(low=100, hours=10),
            "Shortest travel time (9h 00m vs 10h 00m)",
        ),
    ],
)
def test_each_criterion_decides_when_the_earlier_ones_tie(better, worse, reason):
    assert rank([worse, better]) == [1, 0]
    assert recommendation_reason(better, worse) == reason


def test_criteria_order_beats_later_advantages():
    severe_but_fast = summary(low=10, severe=1, hours=1)
    high_but_slow = summary(low=10, high=500, hours=40)
    assert rank([severe_but_fast, high_but_slow]) == [1, 0]


def test_any_no_travel_miles_lose_even_under_half_a_mile():
    # The destination checkpoint can stand for a sliver of road, here 0.3 miles.
    fast_but_blocked = summary(low=500.3, no_travel=0.3, hours=1)
    slow_but_clear = summary(low=500.6, hours=2)

    assert fast_but_blocked.not_advised
    assert rank([fast_but_blocked, slow_but_clear]) == [1, 0]
    assert recommendation_reason(slow_but_clear, fast_but_blocked) == (
        "Avoids no-travel conditions (none vs some)"
    )


def test_sub_mile_differences_do_not_decide():
    a = summary(low=100, high=71.2, hours=10)
    b = summary(low=100, high=70.9, hours=9)
    assert rank([a, b]) == [1, 0]
    assert recommendation_reason(b, a) == "Shortest travel time (9h 00m vs 10h 00m)"


def test_a_few_moderate_miles_do_not_outweigh_hours_of_driving():
    # Seen live: 6 Moderate miles out of 1,164 made a route 2.5 hours slower win.
    faster = summary(low=1158, moderate=6, hours=19)
    slower = summary(low=1338, hours=21)

    assert rank([slower, faster]) == [1, 0]
    assert recommendation_reason(faster, slower) == "Shortest travel time (19h 00m vs 21h 00m)"


def test_full_tie_keeps_routing_order():
    a, b = summary(low=100), summary(low=100)
    assert rank([a, b]) == [0, 1]
    assert recommendation_reason(a, b) == "Ties with the next route on risk and travel time"


def test_single_route():
    assert recommendation_reason(summary(low=1), None) == "Only route found"
