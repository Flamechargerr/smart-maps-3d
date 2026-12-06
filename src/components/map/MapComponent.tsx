import { useEffect, useRef, useState, forwardRef, useImperativeHandle, useEffectEvent } from 'react';
import maplibregl from 'maplibre-gl';
import type { FillExtrusionLayerSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import 'maplibre-gl/dist/maplibre-gl.css';

const STYLES: Record<MapStyle, string | StyleSpecification> = {
  default: 'https://tiles.openfreemap.org/styles/liberty',
  satellite: {
    version: 8,
    sources: {
      'esri-sat': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        attribution: '&copy; Esri'
      }
    },
    layers: [{ id: 'esri-sat-layer', type: 'raster', source: 'esri-sat' }]
  },
  hybrid: {
    version: 8,
    glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
    sources: {
      'esri-sat': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        attribution: '&copy; Esri'
      },
      'roads': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        attribution: '&copy; Esri'
      },
      'labels': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        attribution: '&copy; Esri'
      }
    },
    layers: [
      { id: 'esri-sat-layer', type: 'raster', source: 'esri-sat' },
      { id: 'roads-layer', type: 'raster', source: 'roads', paint: { 'raster-opacity': 0.85 } },
      { id: 'labels-layer', type: 'raster', source: 'labels', paint: { 'raster-opacity': 0.9 } }
    ]
  }
};

const MAP_LOAD_TIMEOUT_MS = 7000;

type LayerWithSource = {
  id: string;
  type?: string;
  source?: string;
  layout?: { ['text-field']?: unknown };
  'source-layer'?: string;
};

/**
 * Dynamically add a fill-extrusion (3D) buildings layer.
 * Finds the correct source name by inspecting existing style layers.
 */
function addBuildingsLayer(map: maplibregl.Map) {
  try {
    if (map.getLayer('3d-buildings')) return;
    const style = map.getStyle();
    const layers = style.layers ?? [];
    const typedLayers = layers as LayerWithSource[];

    // Find the source name used by an existing building layer
    const existingBuildingLayer = typedLayers.find(
      (l) => l['source-layer'] === 'building' && (l.type === 'fill' || l.type === 'fill-extrusion' || l.type === 'line')
    );

    const sourceName = existingBuildingLayer?.source;
    if (!sourceName) return;

    // Find the first symbol/label layer so we can insert buildings below labels
    const labelLayerId = typedLayers.find(
      (l) => l.type === 'symbol' && l.layout?.['text-field']
    )?.id;

    map.addLayer(
      {
        id: '3d-buildings',
        source: sourceName,
        'source-layer': 'building',
        type: 'fill-extrusion',
        minzoom: 14,
        paint: {
          // Height-based color gradient (lighter at base, slightly darker for tall buildings)
          'fill-extrusion-color': [
            'interpolate', ['linear'],
            ['coalesce', ['get', 'render_height'], ['get', 'height'], 0],
            0, '#dde4ee',
            30, '#cdd6e5',
            100, '#b8c6d8',
            300, '#a0b3c8'
          ],
          // Animate height in as zoom increases
          'fill-extrusion-height': [
            'interpolate', ['linear'], ['zoom'],
            14, 0,
            14.5, ['coalesce', ['get', 'render_height'], ['get', 'height'], 5]
          ],
          'fill-extrusion-base': [
            'interpolate', ['linear'], ['zoom'],
            14, 0,
            14.5, ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0]
          ],
          'fill-extrusion-opacity': [
            'interpolate', ['linear'], ['zoom'],
            14, 0,
            14.5, 0.88
          ],
        }
      } as FillExtrusionLayerSpecification,
      labelLayerId
    );
  } catch (e) {
    console.warn('3D buildings layer skipped:', e);
  }
}

export type MapStyle = 'default' | 'satellite' | 'hybrid';

export interface MapHandle {
  flyTo: (opts: maplibregl.FlyToOptions) => void;
  addMarker: (lng: number, lat: number, color?: string, pulse?: boolean) => maplibregl.Marker;
  clearMarkers: () => void;
  drawRoute: (coords: [number, number][]) => void;
  clearRoute: () => void;
  getMap: () => maplibregl.Map | null;
  setStyle: (style: MapStyle) => void;
}

interface Props {
  onMapClick?: (lngLat: { lng: number; lat: number }) => void;
  onMapLoad?: () => void;
}

function renderRoute(map: maplibregl.Map, coordinates: [number, number][]) {
  const data = { type: 'LineString' as const, coordinates };
  const source = map.getSource<maplibregl.GeoJSONSource>('route-line');
  if (source) {
    source.setData(data);
    return;
  }
  map.addSource('route-line', { type: 'geojson', data });
  map.addLayer({
    id: 'route-casing', type: 'line', source: 'route-line',
    paint: { 'line-color': '#1557b0', 'line-width': 8 },
    layout: { 'line-join': 'round', 'line-cap': 'round' }
  });
  map.addLayer({
    id: 'route-main', type: 'line', source: 'route-line',
    paint: { 'line-color': '#4285F4', 'line-width': 5 },
    layout: { 'line-join': 'round', 'line-cap': 'round' }
  });
}

const MapComponent = forwardRef<MapHandle, Props>(({ onMapClick, onMapLoad }, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const clicked = useEffectEvent((lngLat: { lng: number; lat: number }) => onMapClick?.(lngLat));
  const ready = useEffectEvent(() => onMapLoad?.());
  const route = useRef<[number, number][]>([]);
  const switchingStyle = useRef(false);
  const currentStyleRef = useRef<MapStyle>('default');

  useImperativeHandle(ref, () => ({
    flyTo(opts) {
      mapRef.current?.flyTo({ speed: 1.2, curve: 1.42, essential: true, ...opts });
    },
    addMarker(lng, lat, color = '#4285F4', pulse = true) {
      const el = document.createElement('div');
      el.className = 'map-marker-container';
      el.innerHTML = `
        ${pulse ? '<div class="marker-pulse" style="--marker-color: ' + color + '"></div>' : ''}
        <div class="map-marker" style="--marker-color: ${color}">
          <svg width="32" height="44" viewBox="0 0 32 44" fill="none">
            <defs>
              <filter id="pin-shadow" x="-20%" y="-10%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="rgba(0,0,0,0.3)"/>
              </filter>
            </defs>
            <path d="M16 0C7.164 0 0 7.164 0 16c0 12 16 28 16 28s16-16 16-28C32 7.164 24.836 0 16 0z" fill="${color}" filter="url(#pin-shadow)"/>
            <circle cx="16" cy="16" r="7" fill="white"/>
          </svg>
        </div>
      `;
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([lng, lat])
        .addTo(mapRef.current!);
      markersRef.current.push(marker);
      return marker;
    },
    clearMarkers() {
      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
    },
    drawRoute(coords) {
      route.current = coords;
      if (mapRef.current && !switchingStyle.current) renderRoute(mapRef.current, coords);
    },
    clearRoute() {
      route.current = [];
      const map = mapRef.current;
      if (!map || switchingStyle.current) return;
      for (const id of ['route-main', 'route-casing']) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (map.getSource('route-line')) map.removeSource('route-line');
    },
    getMap() { return mapRef.current; },
    setStyle(style) {
      if (currentStyleRef.current === style) return;
      currentStyleRef.current = style;
      switchingStyle.current = true;
      mapRef.current?.setStyle(STYLES[style], { diff: false });
    },
  }));

  useEffect(() => {
    if (!containerRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: STYLES.default as string,
        center: [72.8347, 18.9220],
        zoom: 15,
        pitch: 48,
        fadeDuration: 300
      });
    } catch {
      const timer = window.setTimeout(() => setLoadError('The 3D map needs WebGL. Enable graphics acceleration in your browser and retry.'), 0);
      return () => window.clearTimeout(timer);
    }
    let initialLoadComplete = false;
    const loadTimeout = window.setTimeout(() => {
      setLoadError('The map is taking longer than expected. You can wait or retry.');
    }, MAP_LOAD_TIMEOUT_MS);

    // Navigation
    map.addControl(new maplibregl.NavigationControl({
      showCompass: true, showZoom: true, visualizePitch: true
    }), 'bottom-right');

    // Geolocation
    map.addControl(new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      trackUserLocation: true,
      showAccuracyCircle: true
    }), 'bottom-right');

    // Scale
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120 }), 'bottom-left');

    map.on('load', () => {
      initialLoadComplete = true;
      window.clearTimeout(loadTimeout);
      setLoadError('');
      setLoaded(true);
      ready();

    });

    map.on('error', (e) => {
      if (!initialLoadComplete && !map.isStyleLoaded()) {
        console.warn('Map load error:', e.error);
        setLoadError('Unable to load map data. Check your connection and retry.');
      }
    });

    // Re-add 3D buildings whenever the style is reloaded (initial load or setStyle)
    map.on('style.load', () => {
      switchingStyle.current = false;
      if (route.current.length) renderRoute(map, route.current);
      if (currentStyleRef.current === 'default') {
        addBuildingsLayer(map);
      }
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      clicked({ lng: e.lngLat.lng, lat: e.lngLat.lat });
    });

    mapRef.current = map;
    return () => {
      window.clearTimeout(loadTimeout);
      mapRef.current = null;
      map.remove();
    };
  }, []);

  return (
    <div className="map-wrapper">
      {/* Atmospheric vignette overlay */}
      <div className="map-atmosphere" />
      
      {/* Loading shimmer */}
      {!loaded && (
        <div className="map-loading">
          <div className="loading-globe">
            <div className="globe-ring" />
            <div className="globe-ring delay" />
          </div>
          <span className="loading-text" role="status">{loadError || 'Exploring Earth...'}</span>
          {loadError && <button onClick={() => window.location.reload()}>Retry map</button>}
        </div>
      )}

      <div
        ref={containerRef}
        className="map-canvas"
        style={{ opacity: loaded ? 1 : 0 }}
      />
    </div>
  );
});

MapComponent.displayName = 'MapComponent';
export default MapComponent;
