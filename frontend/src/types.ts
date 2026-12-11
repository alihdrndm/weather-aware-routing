/** 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel. */
export type Level = 0 | 1 | 2 | 3 | 4;

export type Interval = 10 | 25 | 50;

/** [lon, lat], GeoJSON order. */
export type LonLat = [number, number];

export type Place = { lat: number; lon: number; label: string };

/** A what-if added to every forecast value; see "What-if testing" in the README. */
export type Scenario = { wind_mph: number; rain_in_hr: number; snow_in_hr: number };

export type PlanRequest = {
  origin: Place;
  destination: Place;
  departure_at: string;
  load_lb: number;
  interval_mi: Interval;
  scenario?: Partial<Scenario>;
};

export type Checkpoint = {
  mile: number;
  lat: number;
  lon: number;
  eta: string;
  wind_mph: number;
  gust_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  level: Level;
  reason: string;
};

export type Route = {
  id: string;
  label: string;
  polyline: LonLat[];
  distance_mi: number;
  duration_s: number;
  /** Main road numbers, longest driven first; empty when unknown. */
  via: string[];
  checkpoints: Checkpoint[];
  /** Miles at each level, indexed by `Level`. */
  miles_by_level: [number, number, number, number, number];
  avg_level: number;
  rank: number;
  not_advised: boolean;
};

export type Corridor = {
  cell_deg: number;
  hours: number;
  /** Cell centers. */
  cells: LonLat[];
  /** Flat, `cells.length * hours` long: cell `i` at hour `h` is `levels[i * hours + h]`. */
  levels: Level[];
};

export type PlanResponse = {
  departure_at: string;
  routes: Route[];
  recommended_id: string;
  recommendation_reason: string;
  corridor: Corridor;
  /** The what-if this plan was made with, or null for the real forecast. */
  scenario: Scenario | null;
};
