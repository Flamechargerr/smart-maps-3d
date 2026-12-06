import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Compass, ArrowLeft } from 'lucide-react';

import { usePlaceLookup, type SearchResult } from './usePlaceLookup';

interface Props {
  onSelectResult: (result: SearchResult) => void;
  onBack?: () => void;
  showBack?: boolean;
  onFocus?: () => void;
}

export default function SearchPanel({ onSelectResult, onBack, showBack, onFocus }: Props) {
  const [query, setQuery] = useState('');
  const lookup = usePlaceLookup();
  const [focused, setFocused] = useState(false);
  const [suggestedPlaces] = useState([
    'Gateway of India, Mumbai',
    'Marine Drive',
    'Bandra-Worli Sea Link',
    'Chhatrapati Shivaji Terminus',
    'Haji Ali Dargah',
    'Elephanta Caves'
  ]);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSelect = (r: SearchResult) => {
    setQuery(r.display_name.split(',')[0]);
    lookup.clear();
    setFocused(false);
    onSelectResult(r);
  };

  const formatAddr = (n: string) => {
    const p = n.split(',');
    return p.length > 2 ? `${p[0].trim()}, ${p[1].trim()}, ${p[2].trim()}` : n;
  };

  const getTypeIcon = (type: string) => {
    if (!type) return '📍';
    if (type.includes('restaurant') || type.includes('cafe')) return '🍽️';
    if (type.includes('hotel') || type.includes('hostel')) return '🏨';
    if (type.includes('station') || type.includes('stop')) return '🚉';
    if (type.includes('hospital') || type.includes('clinic')) return '🏥';
    if (type.includes('school') || type.includes('university')) return '🎓';
    if (type.includes('temple') || type.includes('mosque') || type.includes('church')) return '🕌';
    if (type.includes('park') || type.includes('garden')) return '🌳';
    if (type.includes('museum') || type.includes('gallery')) return '🏛️';
    return '📍';
  };

  return (
    <div className="search-panel">
      <motion.form onSubmit={e => { e.preventDefault(); setFocused(true); void lookup.search(query); }}
        className={`search-bar glass-panel ${focused ? 'focused' : ''}`}
        layout
        transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
      >
        {showBack ? (
          <button type="button" className="icon-btn" onClick={onBack}><ArrowLeft size={20} /></button>
        ) : (
          <button className="search-icon-wrap" type="submit" aria-label="Search places">
            <Search size={18} className="search-icon" />
          </button>
        )}
        <input
          ref={inputRef}
          type="text"
          className="search-input"
          placeholder="Search places in India"
          value={query}
          onChange={e => { lookup.clear(); setQuery(e.target.value); }}
          onFocus={() => { setFocused(true); onFocus?.(); }}
        />
        {query && (
          <motion.button
            type="button" className="icon-btn"
            onClick={() => { setQuery(''); lookup.clear(); }}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', bounce: 0.5 }}
          >
            <X size={18} />
          </motion.button>
        )}
      </motion.form>

      <AnimatePresence>
        {focused && (
          <motion.div
            className="search-results glass-panel"
            initial={{ opacity: 0, y: -8, scaleY: 0.95 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            exit={{ opacity: 0, y: -8, scaleY: 0.95 }}
            transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
            style={{ transformOrigin: 'top' }}
          >
            {lookup.status && <div className="no-results" role="status">{lookup.status}</div>}
            {lookup.results.map((r, i) => (
              <motion.button
                key={r.place_id}
                className="search-result-item"
                onClick={() => handleSelect(r)}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05, duration: 0.2 }}
              >
                <span className="result-emoji">{getTypeIcon(r.type)}</span>
                <div className="result-text">
                  <span className="result-name">{r.display_name.split(',')[0]}</span>
                  <span className="result-address">{formatAddr(r.display_name)}</span>
                </div>
              </motion.button>
            ))}

            {query.length < 3 && (
              <div className="recent-searches">
                <span className="recent-label">Suggested places</span>
                {suggestedPlaces.map((s, i) => (
                  <motion.button
                    key={i}
                    className="search-result-item"
                    onClick={() => { setQuery(s); void lookup.search(s); }}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                  >
                    <Compass size={16} className="result-icon muted" />
                    <div className="result-text">
                      <span className="result-name">{s}</span>
                    </div>
                  </motion.button>
                ))}
              </div>
            )}

          </motion.div>
        )}
      </AnimatePresence>

      {focused && <div className="search-overlay" onClick={() => { lookup.clear(); setFocused(false); }} />}
    </div>
  );
}
