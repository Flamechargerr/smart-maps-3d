import { useEffect, useRef, useState } from 'react';
import { motion, useIsPresent } from 'framer-motion';
import { Navigation, ArrowLeft, Car, Bike, Footprints, CornerDownRight } from 'lucide-react';

interface Props {
  initialDestination: GeoResult | null;
  onClose: () => void;
  onRoute: (origin: [number, number], dest: [number, number], coords: [number, number][]) => void;
  onClearRoute: () => void;
}

interface GeoResult {
  display_name: string;
  lat: string;
  lon: string;
}

type RouteProfile = 'driving' | 'cycling' | 'walking';

interface OsrmStep {
  name?: string;
  maneuver?: {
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

export default function DirectionsPanel({ initialDestination, onClose, onRoute, onClearRoute }: Props) {
  const [origin, setOrigin] = useState('');
  const [dest, setDest] = useState(initialDestination?.display_name.split(',')[0] ?? '');
  const [profile, setProfile] = useState<RouteProfile>('driving');
  const [originResult, setOriginResult] = useState<GeoResult | null>(null);
  const [destResult, setDestResult] = useState<GeoResult | null>(initialDestination);
  const [originResults, setOriginResults] = useState<GeoResult[]>([]);
  const [destResults, setDestResults] = useState<GeoResult[]>([]);
  const [routeInfo, setRouteInfo] = useState<{ distance: string; duration: string; steps: string[] } | null>(null);
  const [loading, setLoading] = useState(false);

  const [routeError, setRouteError] = useState('');
  const request = useRef<AbortController | null>(null);
  const present = useIsPresent();
  useEffect(() => () => request.current?.abort(), [present]);

  function resetRoute() {
    request.current?.abort();
    setLoading(false);
    setRouteInfo(null);
    setRouteError('');
    onClearRoute();
  }

  const geocode = async (q: string): Promise<GeoResult[]> => {
    if (q.length < 3) return [];
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=4&countrycodes=in`,
        { headers: { 'Accept-Language': 'en' } }
      );
      const data = res.ok ? await res.json() : [];
      return Array.isArray(data) ? data : [];
    } catch { return []; }
  };

  const fetchRoute = async () => {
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
      const url = `${endpoints[profile]}/${originResult.lon},${originResult.lat};${destResult.lon},${destResult.lat}?overview=full&geometries=geojson&steps=true`;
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
      const steps = (route.legs[0]?.steps ?? []).map(step =>
        [step.maneuver?.type, step.maneuver?.modifier, step.name].filter(Boolean).join(' ')
      );
      setRouteInfo({ distance: `${km} km`, duration, steps });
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
      className="directions-panel glass-panel"
      initial={{ x: -320, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -320, opacity: 0 }}
      transition={{ type: 'spring', bounce: 0.15, duration: 0.5 }}
    >
      <div className="dir-header">
        <button className="icon-btn" onClick={onClose}><ArrowLeft size={20} /></button>
        <span className="dir-title">Directions</span>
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
            onClick={() => { if (p.id !== profile) { resetRoute(); setProfile(p.id); } }}
          >
            <p.icon size={18} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      <div className="dir-inputs">
        <div className="dir-input-row">
          <div className="dir-dot origin" />
          <div className="dir-input-wrap">
            <input
              placeholder="Choose starting point"
              value={origin}
              onChange={async e => {
                resetRoute();
                setOrigin(e.target.value);
                setOriginResult(null);
                const r = await geocode(e.target.value);
                setOriginResults(r);
              }}
            />
            {originResults.length > 0 && !originResult && (
              <div className="dir-suggestions">
                {originResults.map((r, i) => (
                  <button key={i} onClick={() => { setOrigin(r.display_name.split(',')[0]); setOriginResult(r); setOriginResults([]); }}>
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
            <input
              placeholder="Choose destination"
              value={dest}
              onChange={async e => {
                resetRoute();
                setDest(e.target.value);
                setDestResult(null);
                const r = await geocode(e.target.value);
                setDestResults(r);
              }}
            />
            {destResults.length > 0 && !destResult && (
              <div className="dir-suggestions">
                {destResults.map((r, i) => (
                  <button key={i} onClick={() => { setDest(r.display_name.split(',')[0]); setDestResult(r); setDestResults([]); }}>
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
        onClick={fetchRoute}
      >
        <Navigation size={18} />
        {loading ? 'Finding route...' : 'Get Directions'}
      </button>

      {routeError && <p role="alert">{routeError}</p>}
      {routeInfo && (
        <motion.div
          className="route-info"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="route-summary">
            <span className="route-duration">{routeInfo.duration}</span>
            <span className="route-distance">{routeInfo.distance}</span>
          </div>
          <div className="route-steps">
            {routeInfo.steps.map((step, i) => (
              <div key={i} className="route-step">
                <CornerDownRight size={14} />
                <span>{step}</span>
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
