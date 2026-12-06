import { useEffect, useRef, useState } from 'react';
import { motion, useIsPresent } from 'framer-motion';
import { usePlaceLookup } from './usePlaceLookup';
import { Search, Navigation, ArrowLeft, Car, Bike, Footprints, Scan, Pencil } from 'lucide-react';

interface Props {
  initialDestination: GeoResult | null;
  onClose: () => void;
  onRoute: (origin: [number, number], dest: [number, number], coords: [number, number][]) => void;
  onPreviewTurn: (center: [number, number], bearing: number, index: number) => void;
  onOverview: (coords: [number, number][]) => void;
  onClearRoute: () => void;
}

interface GeoResult {
  display_name: string;
  lat: string;
  lon: string;
}

type RouteProfile = 'driving' | 'cycling' | 'walking';

interface OsrmStep {
  distance?: number;
  name?: string;
  maneuver?: {
    location?: [number, number];
    bearing_after?: number;
    type?: string;
    modifier?: string;
  };
}

interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: {
    coordinates: [number, number][];
  };
  legs: Array<{
    steps: OsrmStep[];
  }>;
}

interface OsrmResponse {
  routes?: OsrmRoute[];
}

function describeTurn(step: OsrmStep) {
  const maneuver = step.maneuver;
  if (maneuver?.type === 'arrive') return 'Arrive at destination';
  const action = maneuver?.type === 'depart' ? 'Start' :
    [maneuver?.type ?? 'Continue', maneuver?.modifier].filter(Boolean).join(' ');
  return action.charAt(0).toUpperCase() + action.slice(1) + (step.name ? ' on ' + step.name : '');
}

export default function DirectionsPanel({ initialDestination, onClose, onRoute, onClearRoute, onPreviewTurn, onOverview }: Props) {
  const [origin, setOrigin] = useState('');
  const [dest, setDest] = useState(initialDestination?.display_name.split(',')[0] ?? '');
  const [profile, setProfile] = useState<RouteProfile>('driving');
  const [originResult, setOriginResult] = useState<GeoResult | null>(null);
  const [destResult, setDestResult] = useState<GeoResult | null>(initialDestination);
  const originLookup = usePlaceLookup();
  const destLookup = usePlaceLookup();
  const [routeInfo, setRouteInfo] = useState<{ distance: string; duration: string; steps: OsrmStep[]; coords: [number, number][] } | null>(null);
  const [selectedTurn, setSelectedTurn] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const [routeError, setRouteError] = useState('');
  const request = useRef<AbortController | null>(null);
  const present = useIsPresent();
  useEffect(() => () => request.current?.abort(), [present]);

  function resetRoute() {
    request.current?.abort();
    setLoading(false);
    setRouteInfo(null);
    setSelectedTurn(null);
    setRouteError('');
    onClearRoute();
  }

  const fetchRoute = async (travelMode = profile) => {
    if (!originResult || !destResult) return;
    resetRoute();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const endpoints: Record<RouteProfile, string> = {
        driving: 'https://router.project-osrm.org/route/v1/driving',
        cycling: 'https://routing.openstreetmap.de/routed-bike/route/v1/bike',
        walking: 'https://routing.openstreetmap.de/routed-foot/route/v1/foot',
      };
      const url = `${endpoints[travelMode]}/${originResult.lon},${originResult.lat};${destResult.lon},${destResult.lat}?overview=full&geometries=geojson&steps=true`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error('Routing service unavailable');
      const data: OsrmResponse = await res.json();
      const route = data.routes?.[0];
      if (!route?.geometry.coordinates.length) {
        setRouteError('No route found for these places and travel mode.');
        return;
      }
      const km = (route.distance / 1000).toFixed(1);
      const mins = Math.round(route.duration / 60);
      const hrs = Math.floor(mins / 60);
      const duration = hrs > 0 ? `${hrs} hr ${mins % 60} min` : `${mins} min`;
      const steps = route.legs.flatMap(leg => leg.steps);
      setRouteInfo({ distance: `${km} km`, duration, steps, coords: route.geometry.coordinates });
      onRoute(
        [Number(originResult.lon), Number(originResult.lat)],
        [Number(destResult.lon), Number(destResult.lat)],
        route.geometry.coordinates
      );
    } catch {
      if (!controller.signal.aborted) setRouteError('Could not get directions. Please try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return (
    <motion.div
      className={`directions-panel glass-panel ${routeInfo ? 'has-route' : ''}`}
      initial={{ x: -320, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -320, opacity: 0 }}
      transition={{ type: 'spring', bounce: 0.15, duration: 0.5 }}
    >
      <div className="dir-header">
        <button aria-label="Close directions" className="icon-btn" onClick={onClose}><ArrowLeft size={20} /></button>
        <span className="dir-title">{routeInfo ? 'Route preview' : 'Directions'}</span>
        {routeInfo && <button className="edit-route" onClick={resetRoute}><Pencil size={14} /> Edit</button>}
      </div>

      <div className="dir-profiles">
        {[
          { id: 'driving' as RouteProfile, icon: Car, label: 'Drive' },
          { id: 'cycling' as RouteProfile, icon: Bike, label: 'Bike' },
          { id: 'walking' as RouteProfile, icon: Footprints, label: 'Walk' }
        ].map(p => (
          <button
            key={p.id}
            className={`profile-btn ${profile === p.id ? 'active' : ''}`}
            onClick={() => { if (p.id !== profile) {
                setProfile(p.id);
                if (originResult && destResult) void fetchRoute(p.id);
                else resetRoute();
              } }}
          >
            <p.icon size={18} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      {!routeInfo && <>
      <div className="dir-inputs">
        <div className="dir-input-row">
          <div className="dir-dot origin" />
          <div className="dir-input-wrap">
            <form className="dir-lookup" onSubmit={e => { e.preventDefault(); void originLookup.search(origin); }}>
            <input
              placeholder="Choose starting point"
              value={origin}
              onChange={e => {
                resetRoute();
                setOrigin(e.target.value);
                setOriginResult(null);
                originLookup.clear();
              }}
            />
              <button type="submit" aria-label="Search origin" disabled={origin.trim().length < 3}><Search size={16} /></button>
            </form>
            {originLookup.status && <small role="status">{originLookup.status}</small>}
            {originLookup.results.length > 0 && !originResult && (
              <div className="dir-suggestions">
                {originLookup.results.map((r, i) => (
                  <button key={i} onClick={() => { setOrigin(r.display_name.split(',')[0]); setOriginResult(r); originLookup.clear(); }}>
                    {r.display_name.split(',').slice(0, 2).join(',')}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="dir-input-row">
          <div className="dir-dot dest" />
          <div className="dir-input-wrap">
            <form className="dir-lookup" onSubmit={e => { e.preventDefault(); void destLookup.search(dest); }}>
            <input
              placeholder="Choose destination"
              value={dest}
              onChange={e => {
                resetRoute();
                setDest(e.target.value);
                setDestResult(null);
                destLookup.clear();
              }}
            />
              <button type="submit" aria-label="Search dest" disabled={dest.trim().length < 3}><Search size={16} /></button>
            </form>
            {destLookup.status && <small role="status">{destLookup.status}</small>}
            {destLookup.results.length > 0 && !destResult && (
              <div className="dir-suggestions">
                {destLookup.results.map((r, i) => (
                  <button key={i} onClick={() => { setDest(r.display_name.split(',')[0]); setDestResult(r); destLookup.clear(); }}>
                    {r.display_name.split(',').slice(0, 2).join(',')}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <button
        className="route-btn"
        disabled={!originResult || !destResult || loading}
        onClick={() => void fetchRoute()}
      >
        <Navigation size={18} />
        {loading ? 'Finding route...' : 'Get Directions'}
      </button>

      </>}
      {routeError && <p role="alert">{routeError}</p>}
      {routeInfo && (
        <motion.div
          className="route-info"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <p className="route-endpoints">{origin} → {dest}</p>
          <div className="route-summary">
            <span className="route-duration">{routeInfo.duration}</span>
            <span className="route-distance">{routeInfo.distance}</span>
            <button className="route-overview" onClick={() => { setSelectedTurn(null); onOverview(routeInfo.coords); }}>
              <Scan size={16} /> Overview
            </button>
          </div>
          <div className="route-steps">
            {routeInfo.steps.map((step, i) => (
              <button key={i} className="route-step" aria-pressed={selectedTurn === i}
                disabled={!step.maneuver?.location}
                onClick={() => {
                  if (!step.maneuver?.location) return;
                  setSelectedTurn(i);
                  onPreviewTurn(step.maneuver.location, step.maneuver.bearing_after ?? 0, i);
                }}>
                <span className="turn-number">{i + 1}</span>
                <span>{describeTurn(step)}</span>
                {typeof step.distance === 'number' && step.distance > 0 && <small>{step.distance >= 1000 ?
                  (step.distance / 1000).toFixed(1) + ' km' : Math.round(step.distance) + ' m'}</small>}
              </button>
            ))}
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
