import { MapboxOverlay } from '@deck.gl/mapbox';
import type { MapboxOverlayProps } from '@deck.gl/mapbox';
import type { Layer, PickingInfo } from '@deck.gl/core';
import { PathLayer, ScatterplotLayer, SolidPolygonLayer } from '@deck.gl/layers';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { keyframes } from '@mui/material/styles';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useControl, useMap } from 'react-map-gl/maplibre';

import { formatClock } from '../format';
import { usePulse } from '../hooks/usePulse';
import { ALERT_LEVEL, cellLevel, hexRgb, levelRgba } from '../risk';
import { EASE_OUT, REDUCED_MOTION, fadeIn, theme } from '../theme';
import type { Checkpoint, LonLat, PlanResponse, Route } from '../types';
import { ForecastSlider } from './ForecastSlider';
import { LevelBadge } from './LevelBadge';
import { Legend } from './Legend';

/**
 * Where deck layers go in the basemap's layer stack. The interleaved overlay reads `beforeId`
 * from layer props, but deck.gl does not type it there.
 */
export type UnderLabels = { beforeId?: string };

const SELECTED_RGB = hexRgb(theme.palette.primary.main);
const MUTED_RGBA: [number, number, number, number] = [...hexRgb(theme.palette.text.secondary), 150];
const OUTLINE_RGBA: [number, number, number, number] = [...hexRgb(theme.palette.text.primary), 200];
const CELL_ALPHA = 115;
// Low's legend green is too pale to show at a faint alpha; this deeper green at ~16% blends to
// about the legend's pale green on the basemap, so the corridor stays visible on calm days.
const LOW_CELL_RGBA: [number, number, number, number] = [110, 180, 60, 41];
const CLEAR_RGBA: [number, number, number, number] = [0, 0, 0, 0];
const ALERT_CELL_ALPHA = 110;

/** Alert squares fade between 35% and full, slowly, like a sweep passing over them. */
function cellOpacity(phase: number | null) {
  return phase === null ? 1 : 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(2 * Math.PI * phase));
}

/** An alert ring grows fast then settles, fading as it goes; a still ring when motion is reduced. */
function pingProps(phase: number | null) {
  if (phase === null) return { radiusScale: 2, opacity: 0.6 };
  return { radiusScale: 1 + 2.6 * (1 - (1 - phase) ** 3), opacity: 0.9 * (1 - phase) };
}

function DeckOverlay(props: MapboxOverlayProps) {
  const overlay = useControl(() => new MapboxOverlay(props));
  overlay.setProps(props);
  return null;
}

/**
 * Renders every frame while alerts pulse, so it holds only the deck overlay: the slider and
 * legend beside it do not re-render. Only `opacity` and `radiusScale` change per frame; both
 * are GPU uniforms, so deck.gl redraws without rebuilding any attribute.
 */
function PulsingOverlay({
  build,
  active,
}: {
  build: (phase: number | null) => Layer[];
  active: boolean;
}) {
  const phase = usePulse(active);
  const layers = useMemo(() => build(phase), [build, phase]);
  return (
    <DeckOverlay
      interleaved
      layers={layers}
      getCursor={({ isHovering }) => (isHovering ? 'pointer' : 'grab')}
    />
  );
}

type Hover = { checkpoint: Checkpoint; x: number; y: number };

type Props = {
  plan: PlanResponse;
  selectedId: string;
  onSelect: (id: string) => void;
  under: UnderLabels;
  reducedMotion: boolean;
};

/**
 * Everything drawn for one plan. MapPane keys it by plan, so a new plan starts at hour 0
 * with no tooltip, without any reset code.
 */
export function PlanOverlay({ plan, selectedId, onSelect, under, reducedMotion }: Props) {
  const [hour, setHour] = useState(0);
  // The slider thumb follows every input; recoloring the grid can lag a frame behind.
  const mapHour = useDeferredValue(hour);
  const [hover, setHover] = useState<Hover | null>(null);
  const { current: map } = useMap();

  // The tooltip sits at screen pixels, so it would drift from its checkpoint as the map moves.
  useEffect(() => {
    if (!map) return;
    const hide = () => setHover(null);
    map.on('movestart', hide);
    return () => {
      map.off('movestart', hide);
    };
  }, [map]);

  const selected = plan.routes.find((r) => r.id === selectedId);
  const { corridor } = plan;
  const hasAlerts = useMemo(
    () =>
      corridor.levels.some((level) => level >= ALERT_LEVEL) ||
      plan.routes.some((r) => r.checkpoints.some((cp) => cp.level >= ALERT_LEVEL)),
    [plan, corridor],
  );

  const routeLayers = useMemo(() => {
    const path = {
      ...under,
      getPath: (r: Route) => r.polyline,
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
      pickable: true,
      onClick: ({ object }: PickingInfo<Route>) => object && onSelect(object.id),
    } as const;
    const paths = [
      // All routes keep the same data for the plan's life; only the selected layer changes.
      new PathLayer<Route>({
        id: 'routes',
        data: plan.routes,
        getColor: MUTED_RGBA,
        getWidth: 4,
        ...path,
      }),
      // Drawn last, so the selected route sits on top where routes share a road.
      new PathLayer<Route>({
        id: 'selected-route',
        data: selected ? [selected] : [],
        getColor: SELECTED_RGB,
        getWidth: 6,
        ...path,
      }),
    ];
    const pings = new ScatterplotLayer<Checkpoint>({
      id: 'alert-pings',
      data: selected?.checkpoints.filter((cp) => cp.level >= ALERT_LEVEL) ?? [],
      ...under,
      getPosition: (cp) => [cp.lon, cp.lat],
      getLineColor: (cp) => levelRgba(cp.level, 255),
      getRadius: 5.5,
      radiusUnits: 'pixels',
      filled: false,
      stroked: true,
      lineWidthUnits: 'pixels',
      getLineWidth: 2,
    });
    const checkpoints = new ScatterplotLayer<Checkpoint>({
      id: 'checkpoints',
      data: selected?.checkpoints ?? [],
      getPosition: (cp) => [cp.lon, cp.lat],
      getFillColor: (cp) => levelRgba(cp.level, 255),
      getLineColor: OUTLINE_RGBA,
      getRadius: 5.5,
      radiusUnits: 'pixels',
      stroked: true,
      lineWidthUnits: 'pixels',
      getLineWidth: 1,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 90],
      onHover: ({ object, x, y }: PickingInfo<Checkpoint>) =>
        setHover((prev) =>
          !object ? null : prev?.checkpoint === object ? prev : { checkpoint: object, x, y },
        ),
    });
    return { paths, pings, checkpoints };
  }, [plan, selected, onSelect, under]);

  // Cells and their polygons never change for a plan; an hour change only recolors them.
  const corridorLayers = useMemo(() => {
    const half = corridor.cell_deg / 2;
    const cells = {
      data: corridor.cells,
      ...under,
      getPolygon: ([lon, lat]: LonLat): LonLat[] => [
        [lon - half, lat - half],
        [lon + half, lat - half],
        [lon + half, lat + half],
        [lon - half, lat + half],
      ],
      updateTriggers: { getFillColor: mapHour },
      transitions: { getFillColor: reducedMotion ? 0 : 180 },
    };
    const levelAt = (index: number) => cellLevel(corridor.levels, corridor.hours, index, mapHour);
    return {
      base: new SolidPolygonLayer<LonLat>({
        id: 'corridor',
        ...cells,
        getFillColor: (_, { index }) => {
          const level = levelAt(index);
          return level === 0 ? LOW_CELL_RGBA : levelRgba(level, CELL_ALPHA);
        },
      }),
      // A second coat over High and worse only, which is what pulses.
      alerts: new SolidPolygonLayer<LonLat>({
        id: 'corridor-alerts',
        ...cells,
        getFillColor: (_, { index }) => {
          const level = levelAt(index);
          return level >= ALERT_LEVEL ? levelRgba(level, ALERT_CELL_ALPHA) : CLEAR_RGBA;
        },
      }),
    };
  }, [corridor, mapHour, under, reducedMotion]);

  const build = useCallback(
    (phase: number | null) => [
      corridorLayers.base,
      corridorLayers.alerts.clone({ opacity: cellOpacity(phase) }),
      ...routeLayers.paths,
      routeLayers.pings.clone(pingProps(phase)),
      routeLayers.checkpoints,
    ],
    [corridorLayers, routeLayers],
  );

  return (
    <>
      <PulsingOverlay build={build} active={hasAlerts && !reducedMotion} />

      {hover && <CheckpointTooltip {...hover} />}

      <Paper
        variant="outlined"
        sx={{
          position: 'absolute',
          // Above the map canvas, which follows this in the DOM.
          zIndex: 1,
          left: (t) => t.spacing(2),
          right: (t) => t.spacing(2),
          bottom: (t) => t.spacing(4),
          mx: 'auto',
          maxWidth: 640,
          px: 2,
          py: 1.5,
        }}
      >
        <ForecastSlider
          departureAt={plan.departure_at}
          max={corridor.hours - 1}
          hour={hour}
          onHourChange={setHour}
        />
        <Divider sx={{ my: 1 }} />
        <Legend />
        {hasAlerts && (
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
            Rings and pulsing squares mark High or worse.
          </Typography>
        )}
      </Paper>
    </>
  );
}

const TOOLTIP_OFFSET = 'translate(-50%, calc(-100% - 14px))';
const tooltipEnter = keyframes`from { opacity: 0; transform: ${TOOLTIP_OFFSET} scale(0.97); }`;

/** Enters once; moving to the next checkpoint updates it in place, with no second entrance. */
function CheckpointTooltip({ checkpoint: cp, x, y }: Hover) {
  return (
    <Paper
      elevation={3}
      role="tooltip"
      sx={{
        position: 'absolute',
        zIndex: 2,
        left: x,
        top: y,
        transform: TOOLTIP_OFFSET,
        transformOrigin: 'bottom center',
        animation: `${tooltipEnter} 125ms ${EASE_OUT}`,
        [`@media ${REDUCED_MOTION}`]: { animationName: `${fadeIn}` },
        p: 1.5,
        minWidth: 200,
        pointerEvents: 'none',
        typography: 'body2',
      }}
    >
      <Typography variant="subtitle2">
        Mile {Math.round(cp.mile)} · {formatClock(cp.eta)}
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
