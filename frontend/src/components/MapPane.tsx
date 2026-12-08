import Box from '@mui/material/Box';
import useMediaQuery from '@mui/material/useMediaQuery';
import 'maplibre-gl/dist/maplibre-gl.css';
import { memo, useEffect, useRef, useState } from 'react';
import MapGL from 'react-map-gl/maplibre';
import type { MapRef } from 'react-map-gl/maplibre';

import type { Shown } from '../hooks/usePlanner';
import { REDUCED_MOTION } from '../theme';
import type { LonLat, Route } from '../types';
import { PlanOverlay } from './PlanOverlay';
import type { UnderLabels } from './PlanOverlay';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
// Positron's first symbol layer: the grid and routes go under the place names.
const LABELS_LAYER = 'waterway_line_label';
const US_BOUNDS: [LonLat, LonLat] = [
  [-124, 25],
  [-67, 49],
];
const US_VIEW = { bounds: US_BOUNDS, fitBoundsOptions: { padding: 24 } };
// The bottom padding keeps the routes clear of the forecast card.
const FIT_PADDING = { top: 48, left: 48, right: 48, bottom: 180 };

function bounds(routes: Route[]): [LonLat, LonLat] {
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

type Props = {
  shown: Shown | undefined;
  onSelect: (id: string) => void;
};

function MapPane({ shown, onSelect }: Props) {
  const mapRef = useRef<MapRef>(null);
  const reducedMotion = useMediaQuery(REDUCED_MOTION);
  // Undefined until the style has loaded; then whether its labels layer exists to draw under.
  const [under, setUnder] = useState<UnderLabels>();
  const plan = shown?.plan;

  useEffect(() => {
    if (plan && under) {
      mapRef.current?.fitBounds(bounds(plan.routes), {
        padding: FIT_PADDING,
        duration: reducedMotion ? 0 : 900,
      });
    }
  }, [plan, under, reducedMotion]);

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
        // A renamed layer in the unpinned style would make `addLayer(..., beforeId)` throw.
        onLoad={({ target }) =>
          setUnder(target.getLayer(LABELS_LAYER) ? { beforeId: LABELS_LAYER } : {})
        }
      >
        {shown && under && (
          <PlanOverlay
            key={shown.key}
            plan={shown.plan}
            selectedId={shown.selectedId}
            onSelect={onSelect}
            under={under}
            reducedMotion={reducedMotion}
          />
        )}
      </MapGL>
    </Box>
  );
}

export default memo(MapPane);
