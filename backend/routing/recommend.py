from collections.abc import Callable, Sequence
from dataclasses import dataclass

from .risk import Level


@dataclass(frozen=True)
class RiskSummary:
    miles_by_level: tuple[float, ...]
    avg_level: float
    duration_s: int

    @property
    def not_advised(self) -> bool:
        return self.miles_by_level[Level.NO_TRAVEL] > 0


def summarize(levels: Sequence[Level], segment_mi: Sequence[float], duration_s: int) -> RiskSummary:
    miles = [0.0] * len(Level)
    for level, mi in zip(levels, segment_mi, strict=True):
        miles[level] += mi
    total = sum(miles)
    avg = sum(level * mi for level, mi in enumerate(miles)) / total if total else 0.0
    return RiskSummary(tuple(miles), avg, duration_s)


def _hours(seconds: int) -> str:
    minutes = round(seconds / 60)
    return f"{minutes // 60}h {minutes % 60:02d}m"


# Compared in order; the first criterion that differs decides. Miles compare as
# whole miles and the average to one decimal, as the UI shows them, so noise never
# picks the winner: a few Moderate miles must not outweigh hours of driving.
# No Travel comes first because it is worse than Severe, and any of it at all
# comes before its miles, so a sliver that rounds to 0 miles still loses to a
# route that is not flagged "not advised".
CRITERIA: tuple[tuple[str, Callable[[RiskSummary], float], Callable[[float], str]], ...] = (
    (
        "Avoids no-travel conditions",
        lambda s: s.not_advised,
        lambda flag: "some" if flag else "none",
    ),
    ("Fewest no-travel miles", lambda s: round(s.miles_by_level[Level.NO_TRAVEL]), str),
    ("Fewest severe miles", lambda s: round(s.miles_by_level[Level.SEVERE]), str),
    ("Fewest high-risk miles", lambda s: round(s.miles_by_level[Level.HIGH]), str),
    ("Lowest average risk", lambda s: round(s.avg_level, 1), "{:.1f}".format),
    ("Shortest travel time", lambda s: s.duration_s, _hours),
)


def _sort_key(summary: RiskSummary) -> tuple[float, ...]:
    return tuple(value(summary) for _, value, _ in CRITERIA)


def rank(summaries: Sequence[RiskSummary]) -> list[int]:
    """Indexes of `summaries`, best first. Ties keep the routing service's order."""
    return sorted(range(len(summaries)), key=lambda i: _sort_key(summaries[i]))


def recommendation_reason(winner: RiskSummary, runner_up: RiskSummary | None) -> str:
    if runner_up is None:
        return "Only route found"
    for label, value, show in CRITERIA:
        ours, theirs = value(winner), value(runner_up)
        if ours != theirs:
            return f"{label} ({show(ours)} vs {show(theirs)})"
    return "Ties with the next route on risk and travel time"
