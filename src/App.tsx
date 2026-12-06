import { lazy, Suspense, useEffect, useRef, useState, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import maplibregl from 'maplibre-gl';
import {
  Navigation as NavIcon, Compass, Coffee, Fuel, Building2,
  Hotel, ShoppingBag, Landmark, Heart, Box, Hexagon, Zap, Sparkles
} from 'lucide-react';
import './styles/index.css';
import MapComponent, { type MapHandle, type MapStyle } from './components/map/MapComponent';
import SearchPanel from './components/panels/SearchPanel';
import DirectionsPanel from './components/panels/DirectionsPanel';
import LayerSelector from './components/map/LayerSelector';
import PlaceCard, { type PlaceInfo } from './components/panels/PlaceCard';
import type { DeckLayerMode } from './components/map/DeckOverlay';

const DeckOverlay = lazy(() => import('./components/map/DeckOverlay'));

const savedPlacesKey = 'smart-maps.saved-places';

function readSavedPlaces(): PlaceInfo[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(savedPlacesKey) ?? '[]');
    return Array.isArray(data) ? data.filter(place =>
      place && typeof place.name === 'string' && typeof place.address === 'string' &&
      Number.isFinite(place.lat) && Number.isFinite(place.lng) &&
      (place.type === undefined || typeof place.type === 'string')
    ) : [];
  } catch {
    return [];
  }
}

interface SearchResult {
  lat: string;
  lon: string;
  display_name: string;
  type?: string;
}

const EXPLORE_CHIPS = [
  { id: 'restaurants', query: 'restaurant', label: 'Restaurants', icon: Coffee, color: '#ea4335' },
  { id: 'hotels', query: 'hotel', label: 'Hotels', icon: Hotel, color: '#4285f4' },
  { id: 'gas', query: 'fuel', label: 'Petrol', icon: Fuel, color: '#fbbc04' },
  { id: 'atm', query: 'atm', label: 'ATMs', icon: Building2, color: '#34a853' },
  { id: 'shopping', query: 'supermarket', label: 'Shopping', icon: ShoppingBag, color: '#ea4335' },
  { id: 'attractions', query: 'attraction', label: 'Attractions', icon: Landmark, color: '#9c27b0' },
];

export default function App() {
  const mapRef = useRef<MapHandle>(null);
  const [mode, setMode] = useState<'explore' | 'search' | 'directions' | 'saved' | 'visualize'>('explore');
  const [selectedPlace, setSelectedPlace] = useState<PlaceInfo | null>(null);
  const [savedPlaces, setSavedPlaces] = useState(readSavedPlaces);
  const [saveMessage, setSaveMessage] = useState('');
  const isSelected = (place: PlaceInfo) => place.lat === selectedPlace?.lat && place.lng === selectedPlace.lng;
  function toggleSave() {
    if (!selectedPlace) return;
    const next = savedPlaces.some(isSelected)
      ? savedPlaces.filter(place => !isSelected(place)) : [...savedPlaces, selectedPlace];
    setSavedPlaces(next);
    try {
      localStorage.setItem(savedPlacesKey, JSON.stringify(next));
      setSaveMessage('');
    } catch {
      setSaveMessage('Saved changes will last for this session only.');
    }
  }
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [deckMode, setDeckMode] = useState<DeckLayerMode>(null);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const lookupRequest = useRef<AbortController | null>(null);
  const [nearbyStatus, setNearbyStatus] = useState('');
  useEffect(() => () => lookupRequest.current?.abort(), [mode]);
  // Search result → fly + marker
  const handleSearchResult = useCallback((result: SearchResult) => {
    lookupRequest.current?.abort();
    setActiveChip(null);
    setNearbyStatus('');
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);
    mapRef.current?.getMap()?.stop();
    mapRef.current?.clearMarkers();
    mapRef.current?.clearRoute();
    mapRef.current?.flyTo({ center: [lng, lat], zoom: 17, pitch: 55, bearing: -20 });
    mapRef.current?.addMarker(lng, lat, '#ea4335', true);
    setSelectedPlace({
      name: result.display_name.split(',')[0],
      address: result.display_name,
      lat, lng,
      type: result.type?.replace(/_/g, ' ')
    });
    setMode('search');
  }, []);

  // Map click → reverse geocode
  const handleMapClick = useCallback(async (lngLat: { lng: number; lat: number }) => {
    if (mode !== 'explore' && mode !== 'search') return;
    lookupRequest.current?.abort();
    const controller = new AbortController();
    lookupRequest.current = controller;
    setActiveChip(null);
    setNearbyStatus('');
    mapRef.current?.getMap()?.stop();
    mapRef.current?.clearMarkers();
    mapRef.current?.addMarker(lngLat.lng, lngLat.lat);
    setSelectedPlace({ ...lngLat, name: 'Dropped pin', address: `${lngLat.lat.toFixed(5)}, ${lngLat.lng.toFixed(5)}` });
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lngLat.lat}&lon=${lngLat.lng}&format=json&addressdetails=1`,
        { signal: controller.signal, headers: { 'Accept-Language': 'en' } }
      );
      const data = await res.json();
      if (!controller.signal.aborted && data?.display_name) {
        setSelectedPlace({
          name: data.display_name.split(',')[0],
          address: data.display_name,
          lat: lngLat.lat, lng: lngLat.lng,
          type: data.type?.replace(/_/g, ' ')
        });
      }
    } catch (e) { if (!controller.signal.aborted) console.error('Reverse geocode:', e); }
  }, [mode]);

  // Explore chip → search nearby POIs
  const handleExploreChip = useCallback(async (chipId: string) => {
    lookupRequest.current?.abort();
    setNearbyStatus('');
    setSelectedPlace(null);
    if (activeChip === chipId) { setActiveChip(null); mapRef.current?.clearMarkers(); return; }
    const chip = EXPLORE_CHIPS.find(item => item.id === chipId);
    if (!chip) return;
    const controller = new AbortController();
    lookupRequest.current = controller;
    setActiveChip(chipId);
    mapRef.current?.getMap()?.stop();
    mapRef.current?.clearMarkers();
    
    const map = mapRef.current?.getMap();
    if (!map) return;
    const center = map.getCenter();
    setNearbyStatus('Searching nearby…');

    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(chip.query)}&format=json&limit=8&viewbox=${center.lng-0.05},${center.lat+0.05},${center.lng+0.05},${center.lat-0.05}&bounded=1`,
        { signal: controller.signal, headers: { 'Accept-Language': 'en' } }
      );
      if (!res.ok) throw new Error();
      const data: SearchResult[] = await res.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(data)) throw new Error();
      setNearbyStatus(data.length ? `${data.length} nearby · Select a pin for details` : 'No matches in this area.');
      for (const result of data) {
        const marker = mapRef.current?.addMarker(Number(result.lon), Number(result.lat), chip.color, false);
        if (!marker) continue;
        const element = marker.getElement();
        element.setAttribute('role', 'button');
        element.setAttribute('aria-label', result.display_name);
        element.tabIndex = 0;
        element.addEventListener('click', event => {
          event.stopPropagation();
          handleSearchResult(result);
        });
        element.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            element.click();
          }
        });
      }
    } catch {
      if (!controller.signal.aborted) setNearbyStatus('Nearby search is unavailable. Please try again.');
    }
  }, [activeChip, handleSearchResult]);

  const turnMarker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => () => { turnMarker.current?.remove(); }, [mode]);
  function routePadding() {
    const height = window.innerHeight;
    return window.innerWidth <= 700
      ? { left: 28, right: 28, top: 30, bottom: Math.min(Math.round(height * 0.44) + 84, height - 95) }
      : { left: 446, right: 66, top: 46, bottom: 90 };
  }
  function previewTurn(center: [number, number], bearing: number, index: number) {
    const map = mapRef.current?.getMap();
    if (!map) return;
    turnMarker.current?.remove();
    const el = document.createElement('div');
    el.className = 'turn-marker';
    el.textContent = String(index + 1);
    turnMarker.current = new maplibregl.Marker({ element: el }).setLngLat(center).addTo(map);
    const pad = routePadding();
    map.flyTo({ center, zoom: 17, pitch: 50, bearing, duration: 700,
      offset: [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2] });
  }

  const clearRoute = useCallback(() => {
    turnMarker.current?.remove();
    mapRef.current?.clearRoute();
    mapRef.current?.clearMarkers();
  }, []);

  const showOverview = useCallback((coords: [number, number][]) => {
    turnMarker.current?.remove();
    const bounds = coords.reduce<[[number, number], [number, number]]>(([sw, ne], [lng, lat]) => [
      [Math.min(sw[0], lng), Math.min(sw[1], lat)],
      [Math.max(ne[0], lng), Math.max(ne[1], lat)]
    ], [coords[0], coords[0]]);
    mapRef.current?.getMap()?.fitBounds(bounds, {
      padding: routePadding(), pitch: 0, bearing: 0, duration: 650, maxZoom: 17
    });
  }, []);

  const handleRoute = useCallback((origin: [number, number], dest: [number, number], coords: [number, number][]) => {
    const handle = mapRef.current;
    if (!handle || !coords.length) return;
    setSelectedPlace(null);
    handle.clearMarkers();
    handle.drawRoute(coords);
    handle.addMarker(...origin, '#4285F4', true);
    handle.addMarker(...dest, '#ea4335', true);
    showOverview(coords);
  }, [showOverview]);

  const handleStyleChange = useCallback((style: MapStyle) => {
    mapRef.current?.setStyle(style);
  }, []);

  const handleMapLoad = useCallback(() => {
    setMapInstance(mapRef.current?.getMap() ?? null);
  }, []);

  return (
    <div className="app-root">
      {/* ═══ FULL-SCREEN MAP ═══ */}
      <div className="map-fill">
        <MapComponent
          ref={mapRef}
          onMapClick={handleMapClick}
          onMapLoad={handleMapLoad}
        />
        {/* GPU-powered 3D visualization overlay */}
        {mode === 'visualize' && <Suspense fallback={null}><DeckOverlay map={mapInstance} mode={deckMode} /></Suspense>}
      </div>

      {/* ═══ UI OVERLAY ═══ */}
      {mapInstance && <div className="ui-overlay">
        {/* Top bar */}
        <div className="top-section">
          <AnimatePresence mode="wait">
            {(mode === 'explore' || mode === 'search') && (
              <motion.div className="top-panel" key="search-bar"
                initial={{ y: -20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -20, opacity: 0 }}
                transition={{ type: 'spring', bounce: 0.2, duration: 0.5 }}
              >
                <SearchPanel
                  onSelectResult={handleSearchResult}
                  onFocus={() => { setMode('search'); mapRef.current?.getMap()?.stop(); }}
                />
                <motion.button
                  className="directions-fab"
                  onClick={() => { setMode('directions'); mapRef.current?.getMap()?.stop(); }}
                  title="Directions"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                >
                  <NavIcon size={20} />
                </motion.button>
              </motion.div>
            )}

            {mode === 'saved' && (
              <section className="saved-panel glass-panel" key="saved">
                <h2>Saved places</h2>
                {saveMessage && <p role="status">{saveMessage}</p>}
                {savedPlaces.length === 0 && <p>Open a place and tap Save to keep it here.</p>}
                {savedPlaces.map(place => (
                  <button key={place.lat + ',' + place.lng} className="search-result-item"
                    onClick={() => handleSearchResult({
                      display_name: place.address, lat: String(place.lat), lon: String(place.lng), type: place.type
                    })}>{place.name}</button>
                ))}
              </section>
            )}

            {mode === 'directions' && (
              <DirectionsPanel
                key="directions"
                onClose={() => { setSelectedPlace(null); setMode('explore'); mapRef.current?.clearRoute(); mapRef.current?.clearMarkers(); }}
                initialDestination={selectedPlace ? {
                  display_name: selectedPlace.address, lat: String(selectedPlace.lat), lon: String(selectedPlace.lng)
                } : null}
                onRoute={handleRoute}
                onClearRoute={clearRoute}
                onPreviewTurn={previewTurn}
                onOverview={showOverview}
              />
            )}
          </AnimatePresence>

          {(mode === 'explore' || mode === 'search') && nearbyStatus && activeChip &&
            <span className="nearby-status" role="status">{nearbyStatus}</span>}
          {/* Explore chips */}
          {(mode === 'explore' || mode === 'search') && (
            <motion.div
              className="explore-chips"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, type: 'spring', bounce: 0.25 }}
            >
              {EXPLORE_CHIPS.map((chip, i) => (
                <motion.button
                  key={chip.id}
                  className={`explore-chip ${activeChip === chip.id ? 'active' : ''}`}
                  style={{ '--chip-color': chip.color } as React.CSSProperties}
                  onClick={() => handleExploreChip(chip.id)}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.1 * i, type: 'spring' }}
                  whileHover={{ scale: 1.05, y: -2 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <chip.icon size={15} />
                  <span>{chip.label}</span>
                </motion.button>
              ))}
            </motion.div>
          )}
        </div>

        {/* Layer selector */}
        <div className="layer-control-position">
          <LayerSelector onStyleChange={handleStyleChange} />
        </div>

        {/* ═══ 3D VISUALIZATION CONTROLS ═══ */}
        <AnimatePresence>
          {mode === 'visualize' && (
            <motion.div
              className="viz-controls"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={{ type: 'spring' }}
            >
              <span className="viz-btn glass-panel">Simulated Mumbai data</span>
              {[
                { id: 'hexagon' as DeckLayerMode, label: 'Density', icon: Hexagon, desc: '3D Hexagons' },
                { id: 'arcs' as DeckLayerMode, label: 'Connections', icon: Zap, desc: 'Arc Lines' },
                { id: 'trips' as DeckLayerMode, label: 'Simulated trips', icon: Sparkles, desc: 'Animated' },
                { id: 'all' as DeckLayerMode, label: 'All Layers', icon: Box, desc: 'Everything' },
              ].map((viz, i) => (
                <motion.button
                  key={viz.id}
                  className={`viz-btn glass-panel ${deckMode === viz.id ? 'active' : ''}`}
                  onClick={() => {
                    mapRef.current?.getMap()?.stop();
                    setDeckMode(deckMode === viz.id ? null : viz.id);
                    if (viz.id === 'hexagon' || viz.id === 'all') {
                      mapRef.current?.flyTo({ center: [72.8347, 18.94], pitch: 60, zoom: 13, bearing: 30 });
                    }
                  }}
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.04 }}
                  title={viz.desc}
                >
                  <viz.icon size={18} />
                  <span className="viz-label">{viz.label}</span>
                </motion.button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Place card */}
        <AnimatePresence>
          {selectedPlace && (mode === 'explore' || mode === 'search') && (
            <PlaceCard
              key={selectedPlace.lat + ',' + selectedPlace.lng}
              place={selectedPlace}
              saved={savedPlaces.some(isSelected)}
              onToggleSave={toggleSave}
              onClose={() => { lookupRequest.current?.abort(); setSelectedPlace(null); mapRef.current?.clearMarkers(); }}
              onDirections={() => { mapRef.current?.getMap()?.stop(); setMode('directions'); }}
            />
          )}
        </AnimatePresence>

        {/* Bottom navigation */}
        <motion.nav
          className="bottom-nav glass-panel"
          initial={{ y: 80 }}
          animate={{ y: 0 }}
          transition={{ type: 'spring', bounce: 0.2 }}
        >
          {[
            { id: 'explore', label: 'Explore', icon: Compass },
            { id: 'directions', label: 'Go', icon: NavIcon },
            { id: 'visualize', label: '3D demo', icon: Box },
            { id: 'saved', label: 'Saved', icon: Heart },
          ].map(item => (
            <button
              key={item.id}
              className={`nav-item ${mode === item.id || (item.id === 'explore' && mode === 'search') ? 'active' : ''}`}
              onClick={() => {
                lookupRequest.current?.abort();
                setActiveChip(null);
                setNearbyStatus('');
                if (item.id === 'explore') { setMode('explore'); setDeckMode(null); mapRef.current?.clearRoute(); mapRef.current?.clearMarkers(); setSelectedPlace(null); }
                else if (item.id === 'directions') { setMode('directions'); setDeckMode(null); mapRef.current?.getMap()?.stop(); }
                else if (item.id === 'saved') {
                  setMode('saved'); setSelectedPlace(null); setDeckMode(null);
                  mapRef.current?.getMap()?.stop(); mapRef.current?.clearRoute(); mapRef.current?.clearMarkers();
                }
                else if (item.id === 'visualize') {
                  setMode('visualize');
                  clearRoute();
                  setSelectedPlace(null);
                  setDeckMode('all');
                  mapRef.current?.getMap()?.stop();
                  mapRef.current?.flyTo({ center: [72.8347, 18.94], pitch: 60, zoom: 13, bearing: 30 });
                }
              }}
            >
              <item.icon size={22} />
              <span>{item.label}</span>
            </button>
          ))}
        </motion.nav>
      </div>}
    </div>
  );
}
