import math
from dataclasses import dataclass
from enum import IntEnum
from typing import NamedTuple


class Level(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


@dataclass(frozen=True)
class Conditions:
    wind_mph: float
    gust_mph: float
    rain_in_hr: float
    snow_in_hr: float


class Assessment(NamedTuple):
    level: Level
    reason: str


# The brief's ranges share their endpoints (25-34 then 35-44 mph, 0.10-0.25 then
# 0.25-0.50 in/hr), so each band includes its lower bound and excludes its upper one.
# Severe rain and snow keep 1.00 and 3.0 because No Travel starts above them.


def wind_level(mph: float) -> Level:
    if mph < 25:
        return Level.LOW
    if mph < 35:
        return Level.MODERATE
    if mph < 45:
        return Level.HIGH
    if mph < 55:
        return Level.SEVERE
    return Level.NO_TRAVEL


def rain_level(in_hr: float) -> Level:
    if in_hr < 0.10:
        return Level.LOW
    if in_hr < 0.25:
        return Level.MODERATE
    if in_hr < 0.50:
        return Level.HIGH
    if in_hr <= 1.00:
        return Level.SEVERE
    return Level.NO_TRAVEL


def snow_level(in_hr: float) -> Level:
    if in_hr < 0.5:
        return Level.LOW
    if in_hr < 1.0:
        return Level.MODERATE
    if in_hr < 2.0:
        return Level.HIGH
    if in_hr <= 3.0:
        return Level.SEVERE
    return Level.NO_TRAVEL


def wind_level_for_load(mph: float, load_lb: int) -> Level:
    level = wind_level(mph)
    if level == Level.SEVERE and load_lb > 30_000:
        return Level.NO_TRAVEL
    if level == Level.HIGH and load_lb > 40_000:
        return Level.SEVERE
    return level


def assess(conditions: Conditions, load_lb: int) -> Assessment:
    wind = wind_level_for_load(conditions.wind_mph, load_lb)
    rain = rain_level(conditions.rain_in_hr)
    snow = snow_level(conditions.snow_in_hr)
    level = max(wind, rain, snow)

    rain_in_hr = _truncate(conditions.rain_in_hr, 2)
    snow_in_hr = _truncate(conditions.snow_in_hr, 2)
    wind_text = f"wind {_truncate(conditions.wind_mph, 0):.0f} mph"
    if wind > wind_level(conditions.wind_mph):
        wind_text += f" with {load_lb:,} lb load"
    rain_text = f"rain {rain_in_hr:.2f} in/hr"
    snow_text = f"snow {snow_in_hr:.2f} in/hr"

    if level == Level.LOW:
        parts = [wind_text]
        if rain_in_hr > 0:
            parts.append(rain_text)
        if snow_in_hr > 0:
            parts.append(snow_text)
        if len(parts) == 1:
            parts.append("no precipitation")
    else:
        candidates = ((wind_text, wind), (rain_text, rain), (snow_text, snow))
        parts = [text for text, part_level in candidates if part_level == level]
    reason = ", ".join(parts)
    return Assessment(level, reason[0].upper() + reason[1:])


def _truncate(value: float, digits: int) -> float:
    # Rounding could print 44.99 mph as "45 mph" next to a High level.
    scale = 10**digits
    return math.floor(round(value * scale, 6)) / scale
