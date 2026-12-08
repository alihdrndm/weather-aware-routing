import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import type { Place } from '../types';

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    city?: string;
    state?: string;
    country?: string;
    countrycode?: string;
  };
};

// Biases results toward the middle of the contiguous US without excluding elsewhere.
const PHOTON_URL = 'https://photon.komoot.io/api/?limit=5&lang=en&lat=39.8&lon=-98.6&q=';

async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const res = await fetch(PHOTON_URL + encodeURIComponent(query), { signal });
  if (!res.ok) throw new Error('Place search failed');
  const { features } = (await res.json()) as { features: PhotonFeature[] };

  const places = features.map(({ geometry, properties: p }) => {
    const parts = [p.name, p.city !== p.name ? p.city : undefined, p.state];
    if (p.countrycode !== 'US') parts.push(p.country);
    const [lon, lat] = geometry.coordinates;
    return { lat, lon, label: parts.filter(Boolean).join(', ') };
  });
  return places.filter((place, i) => places.findIndex((o) => o.label === place.label) === i);
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

type Props = {
  label: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
};

export function PlaceInput({ label, value, onChange }: Props) {
  const [input, setInput] = useState('');
  const typed = input.trim();
  const query = useDebounced(typed, 300);
  // The user has typed something other than the chosen place's name.
  const editing = typed !== (value?.label ?? '');

  const { data, isFetching } = useQuery({
    queryKey: ['places', query],
    queryFn: ({ signal }) => searchPlaces(query, signal),
    enabled: query.length >= 3 && query !== value?.label,
    staleTime: Infinity,
  });
  // Only results for exactly what is typed, so Enter never picks a stale or the old place.
  const results = editing && query === typed ? (data ?? []) : [];

  return (
    <Autocomplete
      value={value}
      onChange={(_, place) => onChange(place)}
      inputValue={input}
      onInputChange={(_, text) => setInput(text)}
      // The chosen place stays in the options so MUI can match the value, but is hidden while editing.
      options={value ? [...results, value] : results}
      filterOptions={(all) => (editing ? all.filter((place) => place !== value) : all)}
      getOptionLabel={(place) => place.label}
      isOptionEqualToValue={(a, b) => a.label === b.label && a.lat === b.lat && a.lon === b.lon}
      getOptionKey={(place) => `${place.label}|${place.lat}|${place.lon}`}
      loading={editing && typed.length >= 3 && (query !== typed || isFetching)}
      noOptionsText={typed.length < 3 ? 'Type at least 3 letters' : 'No places found'}
      autoHighlight
      renderInput={(params) => <TextField {...params} label={label} required />}
    />
  );
}
