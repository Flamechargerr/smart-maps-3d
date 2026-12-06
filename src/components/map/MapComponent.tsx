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
  startOrbit: () => void;
  stopOrbit: () => void;
}

interface Props {
  onMapClick?: (lngLat: { lng: number; lat: number }) => void;
  onMapLoad?: () => void;
}

const MapComponent = forwardRef<MapHandle, Props>(({ onMapClick, onMapLoad }, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const clicked = useEffectEvent((lngLat: { lng: number; lat: number }) => onMapClick?.(lngLat));
  const ready = useEffectEvent(() => onMapLoad?.());
  const introCancelled = useRef(false);
  const orbitRef = useRef<number | null>(null);
  const routeAnimRef = useRef<number | null>(null);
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
      const map = mapRef.current;
      if (!map) return;
      this.clearRoute();

      // Animated route drawing — progressively reveal the line
      let progress = 0;
      const totalPoints = coords.length;

      map.addSource('route-line', {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords.slice(0, 2) } }
      });
      // Shadow
      map.addLayer({
        id: 'route-shadow', type: 'line', source: 'route-line',
        paint: { 'line-color': 'rgba(26,115,232,0.15)', 'line-width': 16, 'line-blur': 12 },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });
      // Casing
      map.addLayer({
        id: 'route-casing', type: 'line', source: 'route-line',
        paint: { 'line-color': '#1557b0', 'line-width': 8, 'line-gap-width': 0 },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });
      // Main
      map.addLayer({
        id: 'route-main', type: 'line', source: 'route-line',
        paint: { 'line-color': '#4285F4', 'line-width': 5 },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });
      // Animated dots overlay
      map.addLayer({
        id: 'route-dots', type: 'line', source: 'route-line',
        paint: {
          'line-color': '#ffffff',
          'line-width': 2,
          'line-dasharray': [0, 2, 1]
        },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });

      // Progressive reveal animation
      const animate = () => {
        progress = Math.min(progress + 3, totalPoints);
        const source = map.getSource('route-line') as maplibregl.GeoJSONSource;
        if (source) {
          source.setData({
            type: 'Feature', properties: {},
            geometry: { type: 'LineString', coordinates: coords.slice(0, progress) }
          });
        }
        if (progress < totalPoints) {
          routeAnimRef.current = requestAnimationFrame(animate);
        }
      };
      routeAnimRef.current = requestAnimationFrame(animate);
    },
    clearRoute() {
      const map = mapRef.current;
      if (!map) return;
      if (routeAnimRef.current) cancelAnimationFrame(routeAnimRef.current);
      ['route-dots', 'route-main', 'route-casing', 'route-shadow'].forEach(id => {
        if (map.getLayer(id)) map.removeLayer(id);
      });
      if (map.getSource('route-line')) map.removeSource('route-line');
    },
    getMap() { return mapRef.current; },
      setStyle(style) {
        currentStyleRef.current = style;
        mapRef.current?.setStyle(STYLES[style]);
      },
    startOrbit() {
      const map = mapRef.current;
      if (!map) return;
      let bearing = map.getBearing();
      const spin = () => {
        bearing += 0.15;
        map.rotateTo(bearing, { duration: 0, essential: true });
        orbitRef.current = requestAnimationFrame(spin);
      };
      orbitRef.current = requestAnimationFrame(spin);
    },
    stopOrbit() {
      introCancelled.current = true;
      if (orbitRef.current) {
        cancelAnimationFrame(orbitRef.current);
        orbitRef.current = null;
      }
    }
  }));

  useEffect(() => {
    if (!containerRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: STYLES.default as string,
        center: [72.8347, 18.9220],
        zoom: 2.5,
        fadeDuration: 300
      });
    } catch {
      setLoadError('The 3D map needs WebGL. Enable graphics acceleration in your browser and retry.');
      return;
    }
    let initialLoadComplete = false;
    let introTimer: number;
    let orbitTimer: number;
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

      // ═══ CINEMATIC INTRO: Orbit from space to Mumbai ═══
      introTimer = window.setTimeout(() => {
        if (introCancelled.current) return;
        map.flyTo({
          center: [72.8347, 18.9220],
          zoom: 16.5,
          pitch: 62,
          bearing: -30,
          speed: 0.6,
          curve: 1.8,
          essential: true,
          easing: (t: number) => {
            // Custom easing: slow start, smooth middle, gentle end
            return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          }
        });
      }, 400);

      // Start subtle orbit after intro completes
      orbitTimer = window.setTimeout(() => {
        if (introCancelled.current) return;
        let bearing = -30;
        const spin = () => {
          bearing += 0.08;
          if (map.isMoving()) return;
          map.rotateTo(bearing, { duration: 0, essential: true });
          orbitRef.current = requestAnimationFrame(spin);
        };
        orbitRef.current = requestAnimationFrame(spin);
      }, 6500);
    });

    map.on('error', (e) => {
      if (!initialLoadComplete && !map.isStyleLoaded()) {
        console.warn('Map load error:', e.error);
        setLoadError('Unable to load map data. Check your connection and retry.');
      }
    });

    // Re-add 3D buildings whenever the style is reloaded (initial load or setStyle)
    map.on('style.load', () => {
      if (currentStyleRef.current === 'default') {
        addBuildingsLayer(map);
      }
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      // Stop orbit on interaction
      if (orbitRef.current) {
        cancelAnimationFrame(orbitRef.current);
        orbitRef.current = null;
      }
      clicked({ lng: e.lngLat.lng, lat: e.lngLat.lat });
    });

    // Stop orbit on any user interaction
    const stopOrbitOnInteract = () => {
      introCancelled.current = true;
      map.stop();
      if (orbitRef.current) {
        cancelAnimationFrame(orbitRef.current);
        orbitRef.current = null;
      }
    };
    map.on('mousedown', stopOrbitOnInteract);
    map.on('touchstart', stopOrbitOnInteract);

    mapRef.current = map;
    return () => {
      window.clearTimeout(loadTimeout);
      if (orbitRef.current) cancelAnimationFrame(orbitRef.current);
      if (routeAnimRef.current) cancelAnimationFrame(routeAnimRef.current);
      window.clearTimeout(introTimer);
      window.clearTimeout(orbitTimer);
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
