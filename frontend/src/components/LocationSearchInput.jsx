import React, { useState, useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import { searchLocations } from '../utils/geo';

/**
 * Location text input with debounced OpenStreetMap autocomplete suggestions
 * and explicit Find / Enter lookup.
 */
const LocationSearchInput = ({
  value,
  onChange,
  onSelect,
  onError = null,
  placeholder = 'Type city, pharmacy, or hub name',
  required = false,
  inputClassName = 'flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500',
  buttonClassName = 'px-2.5 py-2 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg cursor-pointer',
}) => {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const skipNextSuggestRef = useRef(false);
  const userTypedRef = useRef(false);
  const containerRef = useRef(null);

  // Close the autocomplete dropdown when clicking outside this input group.
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Debounced live location lookup as the user types (skipped on programmatic map/GPS updates).
  useEffect(() => {
    const query = String(value ?? '').trim();
    if (skipNextSuggestRef.current) {
      skipNextSuggestRef.current = false;
      return;
    }
    if (!userTypedRef.current) {
      return;
    }
    if (query.length < 3) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      const hits = await searchLocations(query);
      setSearching(false);
      setSuggestions(hits);
      setOpen(hits.length > 0);
    }, 450);

    return () => clearTimeout(timer);
  }, [value]);

  const chooseSuggestion = (item) => {
    skipNextSuggestRef.current = true;
    userTypedRef.current = false;
    setOpen(false);
    setSuggestions([]);
    onSelect(item);
  };

  // Explicit Find button / Enter-key lookup that selects the top hit while keeping alternatives visible.
  const runExplicitSearch = async ({ autoSelectTop = false } = {}) => {
    const query = String(value ?? '').trim();
    if (query.length < 2) {
      onError?.('Enter at least 2 characters to search on the map.');
      return;
    }
    userTypedRef.current = false;
    setSearching(true);
    const hits = await searchLocations(query);
    setSearching(false);

    if (hits.length === 0) {
      setSuggestions([]);
      setOpen(false);
      onError?.(`No map match found for "${query}". Try adding the city or state name.`);
      return;
    }

    if (autoSelectTop) {
      skipNextSuggestRef.current = true;
      onSelect(hits[0]);
      if (hits.length > 1) {
        setSuggestions(hits);
        setOpen(true);
      } else {
        setOpen(false);
      }
    } else {
      setSuggestions(hits);
      setOpen(true);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="flex gap-1.5">
        <input
          type="text"
          required={required}
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            userTypedRef.current = true;
            onChange(e.target.value);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              runExplicitSearch({ autoSelectTop: true });
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          className={inputClassName}
        />
        <button
          type="button"
          onClick={() => runExplicitSearch({ autoSelectTop: true })}
          disabled={searching}
          className={buttonClassName}
        >
          {searching ? '...' : 'Find'}
        </button>
      </div>

      {open && suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto z-[500] divide-y divide-slate-100">
          {suggestions.map((item, idx) => (
            <li key={`${item.lat}-${item.lng}-${idx}`}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  chooseSuggestion(item);
                }}
                className="w-full text-left px-3 py-2 hover:bg-blue-50 transition-colors flex items-start gap-2 cursor-pointer"
              >
                <MapPin size={13} className="text-blue-600 mt-0.5 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-800 truncate">{item.displayName}</div>
                  <div className="text-[10px] text-slate-400 truncate capitalize">
                    {item.subtitle} • {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default LocationSearchInput;
