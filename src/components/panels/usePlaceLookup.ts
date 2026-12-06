import { useEffect, useRef, useState } from 'react';

export interface SearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
}

export function usePlaceLookup() {
  const request = useRef<AbortController | null>(null);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [status, setStatus] = useState('');
  useEffect(() => () => request.current?.abort(), []);

  function clear() {
    request.current?.abort();
    setResults([]);
    setStatus('');
  }

  async function search(query: string) {
    clear();
    if (query.trim().length < 3) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus('Searching…');
    try {
      const params = new URLSearchParams({ q: query.trim(), format: 'json', limit: '6', countrycodes: 'in' });
      const res = await fetch('https://nominatim.openstreetmap.org/search?' + params, {
        signal: controller.signal, headers: { 'Accept-Language': 'en' }
      });
      if (!res.ok) throw new Error();
      const places = await res.json();
      if (!Array.isArray(places)) throw new Error();
      if (controller.signal.aborted) return;
      setResults(places);
      setStatus(places.length ? '' : 'No matching places found.');
    } catch {
      if (!controller.signal.aborted) setStatus('Place search is unavailable. Please try again.');
    }
  }
  return { results, status, clear, search };
}
