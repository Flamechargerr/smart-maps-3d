import { useState } from 'react';
import { motion } from 'framer-motion';
import { X, Navigation, Share2, MapPin, Heart } from 'lucide-react';

export interface PlaceInfo {
  name: string;
  address: string;
  lat: number;
  lng: number;
  type?: string;
}

interface Props {
  place: PlaceInfo;
  onClose: () => void;
  saved: boolean;
  onToggleSave: () => void;
  onDirections: () => void;
}

export default function PlaceCard({ place, onClose, onDirections, saved, onToggleSave }: Props) {
  const [shareStatus, setShareStatus] = useState('');
  async function sharePlace() {
    const url = `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=17/${place.lat}/${place.lng}`;
    try {
      if (navigator.share) await navigator.share({ title: place.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setShareStatus('Map link copied');
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setShareStatus('Sharing is unavailable in this browser.');
    }
  }
  return (
    <motion.div
      className="place-card glass-panel"
      initial={{ y: 200, opacity: 0, scale: 0.95 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: 200, opacity: 0, scale: 0.95 }}
      transition={{ type: 'spring', bounce: 0.18, duration: 0.6 }}
    >
      {/* Drag handle */}
      <div className="place-drag-handle"><div className="drag-bar" /></div>

      <div className="place-card-header">
        <div className="place-header-text">
          <h3 className="place-name">{place.name}</h3>
          <p className="place-type">{place.type || 'Place'}</p>
        </div>
        <button className="close-btn" onClick={onClose}><X size={20} /></button>
      </div>

      {/* Info rows */}
      <div className="place-info-rows">
        <div className="place-info-row">
          <MapPin size={16} />
          <span>{place.address.split(',').slice(0, 3).join(',')}</span>
        </div>
      </div>

      <div className="place-coords-tag">
        {place.lat.toFixed(5)}°N, {place.lng.toFixed(5)}°E
      </div>

      {/* Action buttons */}
      <div className="place-actions">
        <motion.button
          className="place-action-btn primary"
          onClick={onDirections}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
        >
          <Navigation size={16} />
          <span>Directions</span>
        </motion.button>
        <button className="place-action-btn" aria-pressed={saved} onClick={onToggleSave}>
          <Heart size={16} fill={saved ? 'currentColor' : 'none'} />
          <span>{saved ? 'Saved' : 'Save'}</span>
        </button>
        <motion.button
          className="place-action-btn"
          onClick={sharePlace}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
        >
          <Share2 size={16} />
          <span>Share</span>
        </motion.button>
      </div>
      {shareStatus && <small role="status">{shareStatus}</small>}
    </motion.div>
  );
}
