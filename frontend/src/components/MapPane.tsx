import { MapboxOverlay } from '@deck.gl/mapbox';
import type { MapboxOverlayProps } from '@deck.gl/mapbox';
import type { PickingInfo } from '@deck.gl/core';
import { PathLayer, ScatterplotLayer, SolidPolygonLayer } from '@deck.gl/layers';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import 'maplibre-gl/dist/maplibre-gl.css';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import MapGL, { useControl } from 'react-map-gl/maplibre';
import type { MapRef } from 'react-map-gl/maplibre';

import { formatClock } from '../format';
import { cellLevel, levelRgba, packLevels } from '../risk';
import type { Checkpoint, LonLat, PlanResponse, Route } from '../types';
import { ForecastSlider } from './ForecastSlider';
import { LevelBadge } from './LevelBadge';
import { Legend } from './Legend';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
// The interleaved overlay reads `beforeId` from layer props, but deck.gl does not type it there.
// Positron's first symbol layer: the grid and routes go under the place names.
const UNDER_LABELS = { beforeId: 'waterway_line_label' };
const US_VIEW = {
  bounds: [
    [-124, 25],
    [-67, 49],
  ] as [[number, number], [number, number]],
  fitBoundsOptions: { padding: 24 },
};

const SELECTED_RGB: [number, number, number] = [31, 78, 140];
const MUTED_RGBA: [number, number, number, number] = [120, 128, 140, 150];
const CELL_ALPHA = 115;
// Low's legend green is too pale to show at a faint alpha; this deeper green at ~16% blends to
// about the legend's pale green on the basemap, so the corridor stays visible on calm days.
const LOW_CELL_RGBA: [number, number, number, number] = [110, 180, 60, 41];

function DeckOverlay(props: MapboxOverlayProps) {
  const overlay = useControl(() => new MapboxOverlay(props));
  overlay.setProps(props);
  return null;
}

function bounds(routes: Route[]): [[number, number], [number, number]] {
  let [minLon, minLat, maxLon, maxLat] = [180, 90, -180, -90];
  for (const route of routes) {
    for (const [lon, lat] of route.polyline) {
      minLon = Math.min(minLon, lon);
      maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
  }
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}

type Hover = { checkpoint: Checkpoint; x: number; y: number };

type Props = {
  plan: PlanResponse | undefined;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onTryExample: () => void;
};

function MapPane({ plan, selectedId, onSelect, onTryExample }: Props) {
  const mapRef = useRef<MapRef>(null);
  const [hour, setHour] = useState(0);
  const [hover, setHover] = useState<Hover | null>(null);
  const [shownPlan, setShownPlan] = useState(plan);
  // Remounts the slider, so a new plan starts at departure.
  const [planVersion, setPlanVersion] = useState(0);

  if (plan !== shownPlan) {
    setShownPlan(plan);
    setPlanVersion(planVersion + 1);
    setHour(0);
    setHover(null);
  }

  const corridor = plan?.corridor;
  const levels = useMemo(() => (corridor ? packLevels(corridor.levels) : null), [corridor]);

  useEffect(() => {
    // The bottom padding keeps the routes clear of the forecast card.
    const padding = { top: 48, left: 48, right: 48, bottom: 180 };
    if (plan) mapRef.current?.fitBounds(bounds(plan.routes), { padding, duration: 900 });
  }, [plan]);

  const routeLayers = useMemo(() => {
    if (!plan) return [];
    const selected = plan.routes.find((r) => r.id === selectedId);
    // Draw the selected route last so it sits on top where routes share a road.
    const ordered = [...plan.routes.filter((r) => r !== selected), ...(selected ? [selected] : [])];
    return [
      new PathLayer<Route>({
        id: 'routes',
        data: ordered,
        ...UNDER_LABELS,
        getPath: (r) => r.polyline,
        getColor: (r) => (r === selected ? SELECTED_RGB : MUTED_RGBA),
        getWidth: (r) => (r === selected ? 6 : 4),
        widthUnits: 'pixels',
        capRounded: true,
        jointRounded: true,
        pickable: true,
        onClick: ({ object }) => object && onSelect(object.id),
        updateTriggers: { getColor: selectedId, getWidth: selectedId },
      }),
      new ScatterplotLayer<Checkpoint>({
        id: 'checkpoints',
        data: selected?.checkpoints ?? [],
        getPosition: (cp) => [cp.lon, cp.lat],
        getFillColor: (cp) => levelRgba(cp.level, 255),
        getLineColor: [27, 31, 36, 200],
        getRadius: 5.5,
        radiusUnits: 'pixels',
        stroked: true,
        lineWidthUnits: 'pixels',
        getLineWidth: 1,
        pickable: true,
        autoHighlight: true,
        highlightColor: [255, 255, 255, 90],
        onHover: (info: PickingInfo<Checkpoint>) =>
          setHover(info.object ? { checkpoint: info.object, x: info.x, y: info.y } : null),
      }),
    ];
  }, [plan, selectedId, onSelect]);

  // Cells and their polygons never change for a plan; an hour change only recolors them.
  const corridorLayer = useMemo(() => {
    if (!corridor || !levels) return null;
    const half = corridor.cell_deg / 2;
    return new SolidPolygonLayer<LonLat>({
      id: 'corridor',
      data: corridor.cells,
      ...UNDER_LABELS,
      getPolygon: ([lon, lat]) => [
        [lon - half, lat - half],
        [lon + half, lat - half],
        [lon + half, lat + half],
        [lon - half, lat + half],
      ],
      getFillColor: (_, { index }) => {
        const level = cellLevel(levels, corridor.hours, index, hour);
        return level === 0 ? LOW_CELL_RGBA : levelRgba(level, CELL_ALPHA);
      },
      updateTriggers: { getFillColor: hour },
      transitions: { getFillColor: 180 },
    });
  }, [corridor, levels, hour]);

  const layers = useMemo(
    () => (corridorLayer ? [corridorLayer, ...routeLayers] : routeLayers),
    [corridorLayer, routeLayers],
  );

  return (
    <Box sx={{ position: 'absolute', inset: 0 }}>
      <MapGL
        ref={mapRef}
        mapStyle={STYLE_URL}
        initialViewState={US_VIEW}
        style={{ width: '100%', height: '100%' }}
        dragRotate={false}
        touchPitch={false}
        attributionControl={{ compact: true }}
      >
        <DeckOverlay
          interleaved
          layers={layers}
          getCursor={({ isHovering }) => (isHovering ? 'pointer' : 'grab')}
        />
      </MapGL>

      {hover && <CheckpointTooltip {...hover} />}

      {!plan && (
        <Paper
          variant="outlined"
          sx={{
            position: 'absolute',
            top: { md: 16 },
            bottom: { xs: 40, md: 'auto' },
            left: 16,
            right: 16,
            maxWidth: 360,
            p: 2.5,
          }}
        >
          <Typography variant="subtitle1" component="h2">
            Plan a weather-aware route
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
            Enter a trip to see three routes, the risk at every checkpoint when the truck gets
            there, and a 48-hour forecast along the way.
          </Typography>
          <Button variant="outlined" onClick={onTryExample}>
            Try Chicago to Denver
          </Button>
        </Paper>
      )}

      {plan && (
        <Paper
          variant="outlined"
          sx={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 32,
            mx: 'auto',
            maxWidth: 640,
            px: 2,
            py: 1.5,
          }}
        >
          <ForecastSlider
            key={planVersion}
            departureAt={plan.departure_at}
            onHourChange={setHour}
          />
          <Divider sx={{ my: 1 }} />
          <Legend />
        </Paper>
      )}
    </Box>
  );
}

function CheckpointTooltip({ checkpoint: cp, x, y }: Hover) {
  return (
    <Paper
      elevation={3}
      role="tooltip"
      sx={{
        position: 'absolute',
        left: x,
        top: y,
        transform: 'translate(-50%, calc(-100% - 14px))',
        p: 1.5,
        minWidth: 200,
        pointerEvents: 'none',
        typography: 'body2',
      }}
    >
      <Typography variant="subtitle2">
        Mile {Math.round(cp.mile)} · {formatClock(cp.eta, true)}
      </Typography>
      <Box sx={{ my: 0.75 }}>
        <LevelBadge level={cp.level} />
      </Box>
      {cp.level > 0 && (
        <Typography variant="body2" sx={{ mb: 0.75 }}>
          {cp.reason}
        </Typography>
      )}
      <Typography variant="caption" color="text.secondary" component="div">
        Wind {Math.round(cp.wind_mph)} mph, gusts {Math.round(cp.gust_mph)} mph
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div">
        Rain {cp.rain_in_hr.toFixed(2)} in/hr · Snow {cp.snow_in_hr.toFixed(2)} in/hr
      </Typography>
    </Paper>
  );
}

export default memo(MapPane);
