// Writes src/fixtures/sample-plan.json: a Chicago -> Denver plan shaped exactly like
// POST /api/plan (docs/api.md), so the UI can be built and demoed without the backend.
// Run: pnpm fixture

import { writeFileSync } from 'node:fs';

const DEPARTURE = '2026-12-09T14:00:00Z';
const LOAD_LB = 36000;
const INTERVAL_MI = 25;
const HOURS = 49;
const CELL_DEG = 0.25;
const CORRIDOR_MI = 20;
const AVG_MPH = 58;
const STEP_MI = 6;

const ROUTES = [
  {
    label: 'Route A',
    via: ['I-80', 'I-76'],
    // I-80 across Iowa and Nebraska, I-76 into Denver.
    waypoints: [
      [-87.6298, 41.8781],
      [-88.0817, 41.525],
      [-89.0, 41.39],
      [-90.5776, 41.5236],
      [-91.5302, 41.6611],
      [-92.72, 41.7],
      [-93.6091, 41.6005],
      [-94.9, 41.5],
      [-95.8608, 41.2619],
      [-96.6852, 40.8136],
      [-98.342, 40.9264],
      [-99.0815, 40.6993],
      [-100.7654, 41.1403],
      [-101.7196, 41.1283],
      [-102.4, 40.98],
      [-103.2077, 40.6255],
      [-103.8, 40.25],
      [-104.4, 39.95],
      [-104.9903, 39.7392],
    ],
  },
  {
    label: 'Route B',
    via: ['I-80', 'I-88', 'I-25'],
    // I-88 to the Quad Cities, I-80 west to Wyoming, I-25 south from Cheyenne.
    waypoints: [
      [-87.6298, 41.8781],
      [-88.32, 41.76],
      [-88.75, 41.93],
      [-89.48, 41.84],
      [-90.5776, 41.5236],
      [-91.5302, 41.6611],
      [-93.6091, 41.6005],
      [-95.8608, 41.2619],
      [-96.6852, 40.8136],
      [-98.342, 40.9264],
      [-99.0815, 40.6993],
      [-100.7654, 41.1403],
      [-101.7196, 41.1283],
      [-102.98, 41.14],
      [-103.8, 41.2],
      [-104.8202, 41.14],
      [-104.86, 40.6],
      [-105.0, 40.38],
      [-104.98, 40.05],
      [-104.9903, 39.7392],
    ],
  },
  {
    label: 'Route C',
    via: ['I-70', 'US-36', 'I-55'],
    // I-55 to Springfield, I-72 / US-36 to Kansas City, I-70 across Kansas.
    waypoints: [
      [-87.6298, 41.8781],
      [-88.2, 41.45],
      [-88.9, 40.95],
      [-89.6501, 39.7817],
      [-90.23, 39.73],
      [-91.3585, 39.7084],
      [-92.5, 39.75],
      [-93.55, 39.76],
      [-94.5786, 39.0997],
      [-95.6752, 39.0473],
      [-96.57, 39.18],
      [-97.6114, 38.8403],
      [-98.86, 38.87],
      [-99.3268, 38.8792],
      [-100.48, 39.06],
      [-101.0524, 39.3958],
      [-102.27, 39.31],
      [-103.69, 39.26],
      [-104.4, 39.62],
      [-104.9903, 39.7392],
    ],
  },
];

// Weather: one front drifting east with snow on its cold north side and rain on its
// south side, plus a persistent wind corridor over southeast Wyoming.
function weatherAt(lon, lat, hour) {
  const front = -106 + 0.32 * hour;
  const dx = lon - front;
  const band = Math.exp(-((dx / (dx > 0 ? 1.4 : 3.0)) ** 2)) * Math.min(1, 0.55 + hour / 20);
  const north = clamp((lat - 38.3) / 2.5, 0, 1);
  const wyoming = lat > 40.8 && lon < -103.4 ? 0.9 + 0.1 * Math.sin(hour / 5) : 0;
  const ripple = 4 * Math.sin(lon * 1.7 + hour / 6) + 3 * Math.cos(lat * 2.3 - hour / 9);

  const wind = 13 + ripple + 30 * band * (0.5 + 0.5 * north) + 27 * wyoming;
  const snow = 2.6 * band * north;
  const rain = 0.46 * band * (1 - north) + 0.03 * Math.max(0, Math.sin(lon + hour / 4));
  return {
    wind_mph: round(Math.max(3, wind), 1),
    gust_mph: round(Math.max(5, wind * 1.45), 1),
    rain_in_hr: round(rain, 2),
    snow_in_hr: round(snow, 2),
  };
}

// Mirrors the backend's rules (half-open bands, load rules on wind only).
const band = (v, edges, lastInclusive) => {
  for (let i = 0; i < 3; i++) if (v < edges[i]) return i;
  return (lastInclusive ? v <= edges[3] : v < edges[3]) ? 3 : 4;
};
const windLevel = (w, load) => {
  const base = band(w, [25, 35, 45, 55], false);
  if (w >= 45 && load > 30000) return 4;
  if (w >= 35 && load > 40000) return Math.max(base, 3);
  return base;
};

function assess(w) {
  const wind = windLevel(w.wind_mph, LOAD_LB);
  const rain = band(w.rain_in_hr, [0.1, 0.25, 0.5, 1.0], true);
  const snow = band(w.snow_in_hr, [0.5, 1.0, 2.0, 3.0], true);
  const level = Math.max(wind, rain, snow);
  if (level === 0) {
    const precip =
      w.rain_in_hr > 0 || w.snow_in_hr > 0 ? 'light precipitation' : 'no precipitation';
    return { level, reason: `Wind ${Math.round(w.wind_mph)} mph, ${precip}` };
  }
  const parts = [];
  if (wind === level) {
    const loaded = w.wind_mph >= 35 && w.wind_mph < 55 && windLevel(w.wind_mph, 0) < level;
    parts.push(
      `Wind ${Math.round(w.wind_mph)} mph${loaded ? ` + ${LOAD_LB.toLocaleString('en-US')} lb load` : ''}`,
    );
  }
  if (snow === level) parts.push(`Snow ${w.snow_in_hr.toFixed(2)} in/hr`);
  if (rain === level) parts.push(`Rain ${w.rain_in_hr.toFixed(2)} in/hr`);
  return { level, reason: parts.join(', ') };
}

function densify(waypoints) {
  const out = [waypoints[0]];
  for (let i = 1; i < waypoints.length; i++) {
    const [a, b] = [waypoints[i - 1], waypoints[i]];
    const n = Math.max(1, Math.round(haversineMi(a, b) / STEP_MI));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      // A small sideways wobble so the line reads like a road, zero at the waypoints.
      const wobble = k === n ? 0 : 0.012 * Math.sin(t * Math.PI) * Math.sin(k * 1.3 + i);
      const lon = a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) * wobble;
      const lat = a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) * wobble;
      out.push([round(lon, 5), round(lat, 5)]);
    }
  }
  return out;
}

function buildRoute(spec, i) {
  const polyline = densify(spec.waypoints);
  const cumulative = [0];
  for (let k = 1; k < polyline.length; k++) {
    cumulative.push(cumulative[k - 1] + haversineMi(polyline[k - 1], polyline[k]));
  }
  const distance = cumulative.at(-1);
  const departMs = Date.parse(DEPARTURE);

  const miles = [];
  for (let m = 0; m < distance; m += INTERVAL_MI) miles.push(m);
  miles.push(distance);

  const checkpoints = miles.map((mile) => {
    const [lon, lat] = pointAtMile(polyline, cumulative, mile);
    const hours = mile / AVG_MPH;
    const weather = weatherAt(lon, lat, hours);
    return {
      mile: round(mile, 1),
      lat: round(lat, 4),
      lon: round(lon, 4),
      eta: new Date(departMs + hours * 3600_000).toISOString().replace('.000', ''),
      ...weather,
      ...assess(weather),
    };
  });

  const milesByLevel = [0, 0, 0, 0, 0];
  checkpoints.forEach((c, k) => {
    const next = checkpoints[k + 1];
    if (next) milesByLevel[c.level] += next.mile - c.mile;
  });
  const avg = milesByLevel.reduce((s, m, level) => s + m * level, 0) / distance;

  return {
    id: `r${i + 1}`,
    label: spec.label,
    polyline,
    distance_mi: round(distance, 1),
    duration_s: Math.round((distance / AVG_MPH) * 3600),
    via: spec.via,
    checkpoints,
    miles_by_level: milesByLevel.map((m) => round(m, 1)),
    avg_level: round(avg, 2),
    rank: 0,
    not_advised: milesByLevel[4] > 0,
  };
}

const sortKey = (r) => [
  r.miles_by_level[4],
  r.miles_by_level[3],
  r.miles_by_level[2],
  r.avg_level,
  r.duration_s,
];
const KEY_TEXT = [
  'no-travel miles',
  'severe-risk miles',
  'high-risk miles',
  'average risk',
  'shortest time',
];

function rank(routes) {
  const sorted = [...routes].sort((a, b) => compare(sortKey(a), sortKey(b)));
  sorted.forEach((r, k) => (r.rank = k + 1));
  const [best, second] = sorted;
  const [a, b] = [sortKey(best), sortKey(second)];
  const k = a.findIndex((v, j) => v !== b[j]);
  const fmt = (v) =>
    k === 3 ? v.toFixed(2) : k === 4 ? `${(v / 3600).toFixed(1)} h` : Math.round(v);
  const reason =
    k === 4
      ? `Same risk, ${KEY_TEXT[4]} (${fmt(a[k])} vs ${fmt(b[k])})`
      : `${k === 3 ? 'Lowest' : 'Fewest'} ${KEY_TEXT[k]} (${fmt(a[k])} vs ${fmt(b[k])} on ${second.label})`;
  return { routes: sorted, recommended_id: best.id, recommendation_reason: reason };
}

function corridor(routes) {
  const points = routes.flatMap((r) => r.polyline);
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  const pad = 0.5;
  const cells = [];
  for (let x = snap(Math.min(...lons) - pad); x <= Math.max(...lons) + pad; x += CELL_DEG) {
    for (let y = snap(Math.min(...lats) - pad); y <= Math.max(...lats) + pad; y += CELL_DEG) {
      const center = [round(x, 3), round(y, 3)];
      if (points.some((p) => haversineMi(p, center) <= CORRIDOR_MI)) cells.push(center);
    }
  }
  const levels = [];
  for (const [lon, lat] of cells) {
    for (let h = 0; h < HOURS; h++) levels.push(assess(weatherAt(lon, lat, h)).level);
  }
  return { cell_deg: CELL_DEG, hours: HOURS, cells, levels };
}

function pointAtMile(polyline, cumulative, mile) {
  const k = Math.max(
    1,
    cumulative.findIndex((c) => c >= mile),
  );
  const span = cumulative[k] - cumulative[k - 1] || 1;
  const t = (mile - cumulative[k - 1]) / span;
  const [a, b] = [polyline[k - 1], polyline[k]];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function haversineMi([lon1, lat1], [lon2, lat2]) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
const snap = (v) => (Math.floor(v / CELL_DEG) + 0.5) * CELL_DEG;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

const ranked = rank(ROUTES.map(buildRoute));
const plan = { departure_at: DEPARTURE, ...ranked, corridor: corridor(ranked.routes) };

const out = new URL('../src/fixtures/sample-plan.json', import.meta.url);
writeFileSync(out, JSON.stringify(plan));

for (const r of plan.routes) {
  console.log(
    `${r.label} rank ${r.rank}: ${r.distance_mi} mi, ${r.polyline.length} pts, ` +
      `${r.checkpoints.length} checkpoints, levels ${r.miles_by_level.map(Math.round).join('/')}`,
  );
}
console.log(`Recommended ${plan.recommended_id}: ${plan.recommendation_reason}`);
const perHour = Array.from(
  { length: HOURS },
  (_, h) =>
    plan.corridor.levels.filter((_, i) => i % HOURS === h && plan.corridor.levels[i] >= 2).length,
);
console.log(`${plan.corridor.cells.length} cells; cells at High+ by hour: ${perHour.join(' ')}`);
