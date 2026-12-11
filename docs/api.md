# API

Base URL: `VITE_API_URL` on the frontend (for example `http://localhost:8000`).

## `GET /api/health`

`200 {"status": "ok"}`. The frontend calls it on page load to wake the server.

## `GET /api/places?q=dallas`

Places in the US, Canada and Mexico matching what the user has typed, best first, for the origin and destination fields. `q` is 3 to 100 characters. Backed by TomTom Search and cached for a day.

```json
[{ "label": "Dallas, TX", "lat": 32.77822, "lon": -96.79512 }]
```

`429` after 60 searches in a minute from one visitor; this limit is separate from the plan limit.

## `POST /api/plan`

Request:

```json
{
  "origin": { "lat": 41.8781, "lon": -87.6298, "label": "Chicago, IL" },
  "destination": { "lat": 39.7392, "lon": -104.9903, "label": "Denver, CO" },
  "departure_at": "2026-12-09T14:00:00Z",
  "load_lb": 36000,
  "interval_mi": 25
}
```

- `lat` in [-90, 90], `lon` in [-180, 180]
- `departure_at` is ISO 8601 with a timezone, no earlier than 5 minutes ago and no more than 7 days ahead (the forecast reaches 16 days, and the trip plus the 48-hour corridor must fit)
- `load_lb` is the cargo weight, an integer from 1 to 45000 (with a 35,000 lb empty truck that is the 80,000 lb federal gross limit; routing is asked for the gross weight)
- `interval_mi` is one of 10, 25, 50
- `scenario` is optional: `{ "wind_mph": 25, "rain_in_hr": 0, "snow_in_hr": 0 }`, each field defaulting to 0. The values are added to every forecast hour before scoring: wind 0 to 60 mph (also added to gusts), rain 0 to 2 in/hr, snow 0 to 4 in/hr. The response repeats it as `scenario`, or `null` for the real forecast.

Response `200`:

```json
{
  "departure_at": "2026-12-09T14:00:00Z",
  "routes": [
    {
      "id": "r1",
      "label": "Route A",
      "polyline": [[-87.6298, 41.8781], [-88.1, 41.7]],
      "distance_mi": 1003.4,
      "duration_s": 54320,
      "via": ["I-80", "I-76"],
      "checkpoints": [
        {
          "mile": 25.0,
          "lat": 41.70,
          "lon": -88.10,
          "eta": "2026-12-09T14:27:00Z",
          "wind_mph": 18.2,
          "gust_mph": 29.0,
          "rain_in_hr": 0.02,
          "snow_in_hr": 0.0,
          "level": 0,
          "reason": "Wind 18 mph, no precipitation"
        }
      ],
      "miles_by_level": [812.0, 120.4, 71.0, 0.0, 0.0],
      "avg_level": 0.3,
      "rank": 1,
      "not_advised": false
    }
  ],
  "recommended_id": "r1",
  "recommendation_reason": "Fewest high-risk miles (71 vs 140)",
  "corridor": {
    "cell_deg": 0.25,
    "hours": 49,
    "cells": [[-87.625, 41.875]],
    "levels": [0, 0, 1]
  }
}
```

- `polyline` is `[lon, lat]` pairs (GeoJSON order).
- `via` lists up to three road numbers the route drives longest on, longest first, with Interstates and US routes preferred and roads under 5% of the distance left out. It is empty when the routing service names no roads.
- `level` values: 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel. `miles_by_level` is indexed the same way.
- The first checkpoint is at the origin (mile 0) and the last is at the destination.
- A checkpoint's weather comes from the corridor grid cell that contains it, read at the checkpoint's ETA. Its `lat`/`lon` stay the sampled point on the route.
- `routes` are sorted by `rank` (1 = recommended).
- `corridor.cells` holds cell centers `[lon, lat]`. `corridor.levels` is flat with length `cells.length * hours`, and the level of cell `i` at hour `h` (from departure) is `levels[i * hours + h]`.

Errors are `4xx`/`502` with `{"detail": "human readable message"}` (`400` for validation, with field errors under `errors`, `429` after 20 plans in a minute from one visitor, and `502` when an upstream provider fails).
