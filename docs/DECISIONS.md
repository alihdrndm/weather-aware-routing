# Design decisions

Why the app works the way it does, and what I chose not to do. The rules themselves are in the [README](../README.md).

## Risk rules

**Band edges go to the higher level.** The brief's rain ranges touch, so 0.25 in/hr sits in both Moderate and High. The wind table already puts its edges in the higher level, because 25 to 34 is Moderate and so 35 is High. I used that one rule for all three conditions, and each band includes its lower bound. At an exact edge the driver gets the stronger warning. The one exception follows the brief's wording. No Travel is "more than 1.00" rain and "more than 3.0" snow, so exactly 1.00 and 3.0 stay Severe. `backend/tests/test_risk.py` tests every edge.

**Rain is rain plus showers.** Open-Meteo splits liquid rain into steady `rain` and convective `showers`. A truck drives through both, and showers are often the heaviest bursts. I did not use total `precipitation`, because it includes melted snow and a snowstorm would then count twice.

**Rain and snow are read at the half hour before their timestamp.** Open-Meteo's hourly rain and snow are totals for the hour that ends at the timestamp, while wind is a value at that moment. Without the shift, a truck arriving at 14:05 in a downpour that runs from 14:00 to 15:00 read almost dry. I caught this in review.

**Wind risk uses sustained wind, not gusts.** Forecasts and road advisories mean sustained wind when they say "wind speed", and the brief's thresholds read that way. Gusts run 10 to 20 mph higher. Scoring them would flag ordinary breezy days as Severe on every route, and every route would then carry the same warning. Each checkpoint still shows the gust speed.

**Load rules raise the wind level only.** That is how the brief states them, and a heavy truck's weather problem is crosswind and braking, not rain. "More than 30,000 lb" is strict, so exactly 30,000 lb does not trigger the rule.

**A checkpoint covers half the gap to each neighbour.** Ranking counts miles at each level, so each checkpoint needs a length of road. Half the gap on each side means the destination counts too. With "up to the next checkpoint" instead, a blizzard at the drop-off would count for zero miles. The miles are measured on TomTom's road distance, so they add up to the distance on the route card.

## Ranking

**Danger first, then time.** The brief asks to balance weather risk and travel time. I chose a strict order instead of a weighted score, because a dispatcher can follow "fewer No Travel miles, then fewer Severe miles" and a weight like 0.7 has no meaning to anyone. No Travel comes before Severe because it is worse, and any No Travel at all loses to a clear route, so the recommended route is never also "Not advised".

**Near-equal risk is a tie.** Miles compare as whole miles and average risk to one decimal, which is what the route cards show. In a live test, 6 Moderate miles out of 1,164 made a route 2.5 hours slower win. Rounding the average to one decimal turned that into a tie, and travel time decided. Rounding has edges: 0.04 and 0.06 still land in different tenths. I accepted that because whole-mile rounding works the same way.

**The UI says why the winner won.** The reason is the first criterion where the winner beats the runner-up, such as "Shortest travel time (15h 50m vs 18h 54m)".

## Routes and ETAs

**TomTom for routing.** It was the only free routing API I found that needs no card, plans for trucks, and returns alternatives on long trips. openrouteservice returns alternatives only under 100 km, GraphHopper's free plan has no truck profile, and HERE needs a card.

**ETAs come from TomTom's guidance points.** Each guidance point carries the distance and the travel time to reach it, so the ETA between points is a straight interpolation. That follows slow city stretches and hills better than distance divided by an average speed.

**Trucks are capped at 65 mph.** Without `vehicleMaxSpeed`, Chicago to Denver came out at car speed, about 72 mph on average. Most US states cap trucks at 65 to 70 mph. ETAs pick the forecast hour, so a wrong speed means the wrong weather.

**TomTom gets the gross weight.** TomTom's `vehicleWeight` is the weight of the whole vehicle, and it uses that to avoid roads and bridges with weight limits. I send a 35,000 lb empty tractor and trailer plus the cargo. An empty sleeper tractor with a 53 ft dry van weighs about 33,400 lb, so 35,000 is the cautious end. The federal gross limit on Interstates is 80,000 lb, so cargo is capped at 45,000 lb. The brief's load rules still use the cargo weight, as written.

**Detours fill in when TomTom returns fewer than three routes.** The API routes through a point 12% of the trip length to each side of the midpoint, and keeps a detour only if less than 70% of it overlaps a route it already has. That gives different roads, not copies. When every detour repeats a road, the app shows fewer routes and says so.

## Weather grid

**One shared grid for checkpoints and the heatmap.** The corridor is a grid of 0.25° squares within 25 miles of any route, capped at 500 squares, which grow larger on long trips. Each checkpoint reads the forecast of the square it sits in, at its own ETA. Open-Meteo's free plan allows about 600 locations a minute, and New York to Los Angeles at 10-mile checkpoints needed 1,223 separate points. With the shared grid every trip fits, and a checkpoint's colour always matches the square under it. The cost is that two checkpoints in one square share a forecast, which matters little because the global weather models behind it work at 10 to 25 km.

**A classed grid, not a density heatmap.** Risk is a category. A density heatmap adds nearby points together, so two Moderate squares can look Severe, and the colours shift as you zoom. Each square gets one colour per hour.

**A square and a dot can differ, on purpose.** The square shows the weather at the slider's hour, which starts at departure. The dot shows the weather when the truck reaches it, often hours later. Both read the same square of the same forecast, so moving the slider to the dot's ETA makes the colours match.

**The slider never refetches.** The API sends all 49 hours for every square in one response. Moving the slider only recolours the deck.gl layer. In a Chrome trace while scrubbing, the median frame took 6.9 ms and no network requests went out.

**High and worse pulse.** Low and Moderate stay still. High, Severe and No Travel checkpoints send out a ring every 1.6 s, and their squares fade in and out. Only deck.gl's `opacity` and `radiusScale` change per frame. Both are GPU uniforms, so no attribute is rebuilt, and the animation lives in its own small component so the slider does not re-render with it. With reduced motion on, the rings stand still.

**What-if weather goes into the forecast, not the answer.** A test value is added to the forecast after the forecast cache, then the real rules score it. Editing the API response instead would change colours but leave the ranking, the reasons and the No Travel flags wrong. The what-if plan has its own cache key, and a banner says the weather is not real.

## Caching and limits

- A whole plan is cached for 10 minutes, so a repeat plan returns in about 0.04 s instead of about 9 s.
- Forecasts are cached per location for 30 minutes.
- Place searches are cached for a day.
- One visitor can plan 20 trips a minute and run 60 place searches a minute. An uncached long plan asks Open-Meteo for about 400 locations, so the plan limit protects the free quota.

The cache lives in memory, with one gunicorn worker and four threads so every request shares it. Redis is the next step if the API ever runs more than one worker.

## Place search

The first version searched places straight from the browser with Photon, a free geocoder built for type-ahead. While I was testing the hosted app, Photon stopped answering from my connection, and a grader could hit the same thing. Search now goes through the API to TomTom Search. The app uses one vendor for routes and places, the key stays on the server, and results are cached for a day.

## What I would use with a budget

Every service here had to be free with no card. A company running this for real fleets would change some layers. I only list a layer where a paid option is better for this problem.

| Layer | What I used | What I would pay for | Why |
|---|---|---|---|
| Truck routing | TomTom free tier | [Trimble PC*MILER](https://developer.trimble.com/docs/pc-miler/tools/api/) | It is built only for trucks. Trimble says it covers truck height, weight, and bridge limits, gives state-by-state mileage for fuel tax reports, and runs the same engine as its in-cab navigation, so the planned route is the driven route. These are Trimble's own claims. |
| Rest breaks in ETAs | Not modelled | [HERE Routing v8](https://docs.here.com/routing/docs/route-driver-schedule) with `driver[schedule]` | It takes the driver's work and rest pattern and splits the route around the breaks, so a 45-hour trip gets real stops. This fixes the biggest gap in my ETAs. |
| Weather on the road | Air forecast from Open-Meteo | A road-surface forecast, such as the [Vaisala Xweather Road Weather API](https://www.xweather.com/road-weather) or [DTN](https://www.dtn.com/weather/transportation/clearpath-weather/) | Trucks crash on ice and slush, not on a rain rate. These forecast the pavement state: dry, wet, slush, snow, or ice, plus road temperature. Light rain at -1 °C is Low in my rules and dangerous on the road. |
| Official warnings | None | [NWS alerts API](https://www.weather.gov/documentation/services-web-api) | It is free, so money was not the reason. I left it out to keep to the brief. Blizzard and high-wind warnings along the route are exactly what a dispatcher acts on. |
| Hosting | Render free, sleeps after 15 minutes | Render's always-on [Starter](https://render.com/pricing) instance, about $7 a month | It removes the one-minute wait after a quiet spell. |
| Cache | Memory of one process | Redis | Every instance would share plans and forecasts, so the API could run more than one worker. |

Two options I looked at and would not pick:

- [Google's large vehicle routing](https://developers.google.com/maps/documentation/routes/lvr) covers the lower 48 states, but Google calls some of its routes "best effort", says they may still cross restricted roads, and leaves out truck tolls.
- Paid place search, such as [Google Places Autocomplete](https://developers.google.com/maps/documentation/places/web-service/session-pricing), finds more businesses and addresses. Dispatchers mostly type cities and depots, and TomTom Search already finds those.

## What I would do next

- Add driver rest breaks to ETAs: 11 hours of driving, then a break.
- Show gusts as a separate advisory instead of ignoring them in the score.
- Overlay National Weather Service alerts.
- Show each checkpoint's time in its local time zone as well as the viewer's.
- Move the cache to Redis.
