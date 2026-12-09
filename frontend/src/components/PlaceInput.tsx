import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { api } from '../api';
import type { Place } from '../types';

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

  const { data, isFetching, isError } = useQuery({
    queryKey: ['places', query],
    queryFn: ({ signal }) => api.places(query, signal),
    enabled: query.length >= 3 && query !== value?.label,
    staleTime: Infinity,
    // One quick retry; a search that keeps failing should say so, not spin.
    retry: 1,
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
      noOptionsText={
        typed.length < 3
          ? 'Type at least 3 letters'
          : isError
            ? 'Place search is not answering. Try again in a moment.'
            : 'No places found'
      }
      autoHighlight
      renderInput={(params) => <TextField {...params} label={label} required />}
    />
  );
}
