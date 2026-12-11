# Weather-aware truck routing

Plan a truck trip and get three routes, each scored by the weather the truck will meet at every checkpoint when it gets there.

- Live app: https://weather-aware-routing-xi.vercel.app
- API: https://weather-aware-routing-api-66ai.onrender.com/api/health

The API runs on Render's free plan and sleeps after 15 minutes without traffic. The first request after that takes up to a minute, and the page shows "Waking up the server" while it waits.

## What it does

1. You enter an origin, a destination, a departure time, the cargo weight, and how often to check the weather, every 10, 25, or 50 miles.
2. The API asks TomTom for up to three truck routes. If TomTom returns fewer, it asks for detours through a point to each side of the trip.
3. It drops a checkpoint every 10, 25, or 50 miles along each route and works out when the truck reaches it, from TomTom's own travel times.
4. It reads the Open-Meteo forecast for each checkpoint at that arrival time and gives the checkpoint a risk level from the rules below.
5. It ranks the routes and says why the winner won.
6. The map shows the routes, the checkpoints of the selected route, and a weather grid along the corridor. The slider moves that grid through the next 48 hours from departure.

## How risk is scored

Each checkpoint gets the worst level of its wind, rain, and snow. The brief's ranges touch at their edges, so every band includes its lower bound and excludes its upper bound, except where the brief writes "more than".

| Level | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
|---|---|---|---|
| Low | under 25 | under 0.10 | under 0.5 |
| Moderate | 25 to under 35 | 0.10 to under 0.25 | 0.5 to under 1.0 |
| High | 35 to under 45 | 0.25 to under 0.50 | 1.0 to under 2.0 |
| Severe | 45 to under 55 | 0.50 to 1.00 | 2.0 to 3.0 |
| No Travel | 55 and over | over 1.00 | over 3.0 |

The cargo weight can only raise the wind level:

- 45 to 55 mph with more than 30,000 lb of cargo is No Travel.
- 35 to 45 mph with more than 40,000 lb of cargo is Severe.

Wind means sustained wind at 10 m. Gusts show on each checkpoint but are not scored. Rain means rain plus showers. Snow is scored on its own.

## How the recommendation works

Routes are compared on these questions in order. The first one where they differ decides:

1. Does the route avoid No Travel conditions completely?
2. Fewest No Travel miles.
3. Fewest Severe miles.
4. Fewest High miles.
5. Lowest average risk, distance-weighted, to one decimal.
6. Shortest travel time.

Danger decides first. When two routes are equally safe to one decimal of average risk, the faster one wins, so a few Moderate miles never outweigh hours of driving. A route with any No Travel miles is marked **Not advised**.

The reasons behind each choice are in [the design decisions](docs/DECISIONS.md). The request and response shapes are in [the API reference](docs/api.md).

## What it does not model

- Driver rest breaks. ETAs assume nonstop driving, so a 45-hour trip is 45 hours at the wheel.
- Live traffic. Plans are for a future departure, so TomTom plans without traffic.
- More than three routes are never shown, and fewer than three can come back when the detours repeat an existing road.

## What-if testing

Real weather is usually calm, so High, Severe and No Travel are rare on a live plan. To see them, add weather in the browser:

1. Open DevTools and go to the Console.
2. Run `localStorage.setItem('wx-scenario', '{"wind_mph":25}')`.
3. Plan a trip.

The API adds 25 mph to every forecast hour, then runs the same risk rules and ranking as a real plan. A banner names the added weather, and High or worse checkpoints and squares pulse on the map. `rain_in_hr` and `snow_in_hr` work the same way. To go back to the real forecast, run `localStorage.removeItem('wx-scenario')`.

## Run it locally

You need Python 3.12 with [uv](https://docs.astral.sh/uv/), Node with pnpm, and a free [TomTom key](https://developer.tomtom.com/) with the **Routing API** and **Search API** products turned on.

Start the API:

```sh
cd backend
cp .env.example .env
# Put your TomTom key in TOMTOM_API_KEY.
uv sync
set -a && . ./.env && set +a
uv run python manage.py runserver 8000
```

Start the web app in a second terminal:

```sh
cd frontend
cp .env.example .env
pnpm install
pnpm dev
```

Open http://localhost:5173.

## Run the checks

```sh
cd backend && uv run pytest && uv run ruff check . && uv run ruff format --check .
cd frontend && pnpm verify
```

`pnpm verify` runs ESLint, Prettier, the type check, the Vitest tests, and the production build.

## Project layout

- `backend/routing/risk.py`: the risk bands and load rules.
- `backend/routing/recommend.py`: the ranking and the reason text.
- `backend/routing/geo.py`: checkpoints, distances, and ETA interpolation.
- `backend/routing/corridor.py`: the weather grid along the routes.
- `backend/routing/services.py`: puts a plan together and caches it.
- `backend/routing/providers/`: the TomTom and Open-Meteo clients.
- `frontend/src/components/`: the form, route cards, map layers, and forecast slider.

## Hosting

The web app is on Vercel and deploys on every push to `main`. The API is on Render's free plan, built from `backend/Dockerfile`. Render needs `TOMTOM_API_KEY`, `DJANGO_SECRET_KEY`, `ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS`. Vercel needs `VITE_API_URL`.
