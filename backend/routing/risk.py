import math
from collections.abc import Callable
from dataclasses import dataclass
from enum import IntEnum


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


def level(conditions: Conditions, load_lb: int) -> Level:
    """The worst of the wind (with the load rules), rain and snow levels."""
    return max(
        wind_level_for_load(conditions.wind_mph, load_lb),
        rain_level(conditions.rain_in_hr),
        snow_level(conditions.snow_in_hr),
    )


def reason(conditions: Conditions, load_lb: int) -> str:
    """The conditions that set the level, or all of them when it is Low."""
    wind = wind_level_for_load(conditions.wind_mph, load_lb)
    rain = rain_level(conditions.rain_in_hr)
    snow = snow_level(conditions.snow_in_hr)
    worst = max(wind, rain, snow)

    rain_in_hr = _shown(conditions.rain_in_hr, 2, rain_level)
    snow_in_hr = _shown(conditions.snow_in_hr, 2, snow_level)
    wind_text = f"wind {_shown(conditions.wind_mph, 0, wind_level):.0f} mph"
    if wind > wind_level(conditions.wind_mph):
        wind_text += f" with {load_lb:,} lb load"
    rain_text = f"rain {rain_in_hr:.2f} in/hr"
    snow_text = f"snow {snow_in_hr:.2f} in/hr"

    if worst == Level.LOW:
        parts = [wind_text]
        if rain_in_hr > 0:
            parts.append(rain_text)
        if snow_in_hr > 0:
            parts.append(snow_text)
        if len(parts) == 1:
            parts.append("no precipitation")
    else:
        candidates = ((wind_text, wind), (rain_text, rain), (snow_text, snow))
        parts = [text for text, part_level in candidates if part_level == worst]
    text = ", ".join(parts)
    return text[0].upper() + text[1:]


def _shown(value: float, digits: int, band: Callable[[float], Level]) -> float:
    """`value` cut to `digits`, staying in the same band so the text matches the level."""
    scale = 10**digits
    # Cutting keeps 44.99 mph from printing as "45 mph" next to a High level...
    down = math.floor(round(value * scale, 6)) / scale
    if band(down) == band(value):
        return down
    # ...but rain 1.004 in/hr is No Travel, while 1.00 is still Severe.
    return math.ceil(value * scale) / scale
