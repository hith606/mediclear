import React, { useState, useEffect, useRef } from 'react';
import { api, getCachedData, setCachedData } from '../services/api';
import GeoMap from '../components/GeoMap';
import LocationSearchInput from '../components/LocationSearchInput';
import SignaturePad from '../components/SignaturePad';
import { getBrowserCoordinatesDetailed, formatGeoError, reverseGeocode } from '../utils/geo';
import { 
  Truck, ArrowRight, CheckCircle, Navigation, MapPin, 
  Map, Clock, Info, ShieldCheck, ChevronDown, ChevronUp
} from 'lucide-react';

const SupplyChainTracking = () => {
  const [user, setUser] = useState(() => {
    try {
      const s = localStorage.getItem('user');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
  const cacheKey = user ? `tracking:${user.username}` : 'tracking:anon';
  const cached = getCachedData(cacheKey);
  const [shipments, setShipments] = useState(() => cached?.shipments ?? []);
  const [partners, setPartners] = useState(() => cached?.partners ?? []);
  const [batches, setBatches] = useState(() => cached?.batches ?? []);
  
  // Tab control
  const [activeTab, setActiveTab] = useState('active-shipments');
  const [selectedShipment, setSelectedShipment] = useState(null);

  // New Shipment Form State
  const [shipmentForm, setShipmentForm] = useState({
    batch_number: '',
    receiver_id: '',
    serial_numbers: '',
    location: '',
    lat: '',
    lng: '',
    destination_location: '',
    destination_lat: '',
    destination_lng: ''
  });
  const [pickMode, setPickMode] = useState('origin'); // 'origin' | 'destination'

  // Transit Update Form State
  const [transitUpdate, setTransitUpdate] = useState({
    location: '',
    lat: '',
    lng: ''
  });

  // Receive Cargo Form State (Pharmacy also attaches drawn signature proof)
  const [receiveForm, setReceiveForm] = useState({
    location: '',
    lat: '',
    lng: '',
    signature_data: '',
    signed_by: ''
  });

  const [loading, setLoading] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [liveTracking, setLiveTracking] = useState(false);
  const [liveCoords, setLiveCoords] = useState(null);
  const [liveStatus, setLiveStatus] = useState('');
  const [mapFocusPoint, setMapFocusPoint] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const watchIdRef = useRef(null);
  const lastLivePushRef = useRef(0);

  // Stops browser watchPosition live GPS broadcasting and clears the live indicator.
  const stopLiveTracking = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setLiveTracking(false);
    setLiveStatus('');
  };

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  useEffect(() => {
    stopLiveTracking();
  }, [selectedShipment?.shipment_id, activeTab]);

  // Fetches the user's browser GPS once, centers the map, and reverse-geocodes the place name.
  const fillGpsCoordinates = async (setter, { withAddress = true } = {}) => {
    setError('');
    setGpsLoading(true);
    const { coords, errorMessage } = await getBrowserCoordinatesDetailed();
    if (coords) {
      const lat = Number(coords.latitude.toFixed(6));
      const lng = Number(coords.longitude.toFixed(6));
      setter((prev) => ({
        ...prev,
        lat,
        lng,
      }));
      setMapFocusPoint({ lat, lng, key: Date.now() });
      const place = withAddress ? await reverseGeocode(lat, lng) : null;
      if (place) {
        setter((prev) => ({ ...prev, location: place }));
      }
      setSuccess(`GPS locked: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
    } else {
      setError(errorMessage || 'Unable to read browser GPS. Please allow location permission or click on the map.');
    }
    setGpsLoading(false);
  };

  // Applies a chosen dropdown suggestion (From, To, Transit, or Receipt) and pans the map to it.
  const applyLocationSelection = (target, item) => {
    const { lat, lng, displayName } = item;
    setError('');
    if (target === 'origin') {
      setShipmentForm((prev) => ({ ...prev, location: displayName, lat, lng }));
    } else if (target === 'destination') {
      setShipmentForm((prev) => ({ ...prev, destination_location: displayName, destination_lat: lat, destination_lng: lng }));
    } else if (target === 'transit') {
      setTransitUpdate((prev) => ({ ...prev, location: displayName, lat, lng }));
    } else if (target === 'receive') {
      setReceiveForm((prev) => ({ ...prev, location: displayName, lat, lng }));
    }
    setMapFocusPoint({ lat, lng, key: Date.now() });
    setSuccess(`Selected "${displayName}" (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
  };

  // Handles clicks on the Dispatch map to populate either From (Origin) or To (Destination) fields.
  const handleDispatchMapClick = async ({ lat, lng }) => {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    const mode = pickMode;

    if (mode === 'origin') {
      setShipmentForm((prev) => ({
        ...prev,
        lat: roundedLat,
        lng: roundedLng,
        location: prev.location || 'Resolving address...',
      }));
      const place = await reverseGeocode(roundedLat, roundedLng);
      setShipmentForm((prev) => ({ ...prev, location: place }));
      setSuccess(`From location picked on map: ${place}`);
    } else {
      setShipmentForm((prev) => ({
        ...prev,
        destination_lat: roundedLat,
        destination_lng: roundedLng,
        destination_location: prev.destination_location || 'Resolving address...',
      }));
      const place = await reverseGeocode(roundedLat, roundedLng);
      setShipmentForm((prev) => ({ ...prev, destination_location: place }));
      setSuccess(`To destination picked on map: ${place}`);
    }
  };

  // Handles clicks on the Route Audit map to draft a Receipt (receiver) or Transit (Distributor) stop.
  const handleTrackerMapClick = async ({ lat, lng }) => {
    if (!selectedShipment || selectedShipment.status !== 'In Transit' || !user) return;
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    const place = await reverseGeocode(roundedLat, roundedLng);

    if (selectedShipment.receiver_id === user._id) {
      setReceiveForm((prev) => ({ ...prev, location: place, lat: roundedLat, lng: roundedLng }));
      setSuccess(`Receipt point picked on map: ${place}`);
    } else if (user.role === 'Distributor' && selectedShipment.sender_id === user._id) {
      setTransitUpdate({ location: place, lat: roundedLat, lng: roundedLng });
      setSuccess(`Transit point picked on map: ${place}`);
    }
  };

  // Toggles continuous browser GPS tracking for Distributors (Manufacturers can only track path).
  const toggleLiveTracking = () => {
    if (user?.role !== 'Distributor') {
      setError('Only the Distributor can start Live Logistics GPS. Manufacturers can track route progress here.');
      return;
    }
    if (liveTracking) {
      stopLiveTracking();
      return;
    }
    if (!selectedShipment || selectedShipment.status !== 'In Transit') return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Live GPS tracking is not supported in this browser.');
      return;
    }

    const shipmentId = selectedShipment.shipment_id;
    lastLivePushRef.current = 0;
    setLiveTracking(true);
    setLiveStatus('Acquiring live GPS signal...');
    setError('');

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLiveCoords({ lat, lng });
        setMapFocusPoint({ lat, lng, key: Date.now() });

        const now = Date.now();
        if (now - lastLivePushRef.current < 15000) {
          setLiveStatus(`Live GPS active (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
          return;
        }
        lastLivePushRef.current = now;

        try {
          const place = await reverseGeocode(lat, lng);
          await api.tracking.updateLocation(shipmentId, {
            location: `${place} (Live GPS)`,
            coordinates: { lat, lng },
          });
          setLiveStatus(`Synced ${place} at ${new Date().toLocaleTimeString()}`);
          const freshRes = await api.tracking.getShipments();
          setShipments(freshRes.data);
          const freshSelected = freshRes.data.find((s) => s.shipment_id === shipmentId);
          if (freshSelected) setSelectedShipment(freshSelected);
        } catch (err) {
          setLiveStatus(err.response?.data?.detail || 'Live GPS ping queued (retrying next interval)');
        }
      },
      (err) => {
        setError(`Live GPS error: ${formatGeoError(err)}`);
        stopLiveTracking();
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  };

  const loadData = async () => {
    try {
      const userString = localStorage.getItem('user');
      if (!userString) return;
      const loggedUser = JSON.parse(userString);
      setUser(loggedUser);

      let targetRole = '';
      if (loggedUser.role === 'Manufacturer') targetRole = 'Distributor';
      else if (loggedUser.role === 'Distributor') targetRole = 'Pharmacy';

      const [shipRes, batchRes, partnerRes] = await Promise.all([
        api.tracking.getShipments(),
        api.medicine.getBatches(),
        targetRole ? api.auth.getPartners(targetRole) : Promise.resolve({ data: [] }),
      ]);

      setShipments(shipRes.data);
      setBatches(batchRes.data);
      if (batchRes.data.length > 0) {
        setShipmentForm(prev => ({ ...prev, batch_number: batchRes.data[0].batch_number }));
      }
      if (targetRole) {
        setPartners(partnerRes.data);
        if (partnerRes.data.length > 0) {
          setShipmentForm(prev => ({ ...prev, receiver_id: partnerRes.data[0]._id }));
        }
      }
      setCachedData(cacheKey, {
        shipments: shipRes.data,
        batches: batchRes.data,
        partners: targetRole ? partnerRes.data : [],
      });
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateShipment = async (e) => {
    e.preventDefault();
    setError(''); setSuccess(''); setLoading(true);

    try {
      // Split serials by comma or newline
      const serialsList = shipmentForm.serial_numbers
        .split(/[\n,]+/)
        .map(s => s.trim())
        .filter(s => s.length > 0);

      if (serialsList.length === 0) {
        throw new Error("You must enter at least one serial number.");
      }

      const parsedOriginLat = parseFloat(shipmentForm.lat);
      const parsedOriginLng = parseFloat(shipmentForm.lng);
      if (
        shipmentForm.lat === '' ||
        shipmentForm.lng === '' ||
        !Number.isFinite(parsedOriginLat) ||
        !Number.isFinite(parsedOriginLng)
      ) {
        throw new Error('Please pick a From (Origin) location on the map, use GPS, or enter coordinates.');
      }

      const hasDestCoords =
        shipmentForm.destination_lat !== '' &&
        shipmentForm.destination_lng !== '' &&
        Number.isFinite(parseFloat(shipmentForm.destination_lat)) &&
        Number.isFinite(parseFloat(shipmentForm.destination_lng));

      const originCoords = {
        lat: parsedOriginLat,
        lng: parsedOriginLng
      };

      await api.tracking.createShipment({
        batch_number: shipmentForm.batch_number,
        receiver_id: shipmentForm.receiver_id,
        serial_numbers: serialsList,
        location: shipmentForm.location,
        coordinates: originCoords,
        origin_location: shipmentForm.location,
        origin_coordinates: originCoords,
        ...(shipmentForm.destination_location ? { destination_location: shipmentForm.destination_location } : {}),
        ...(hasDestCoords
          ? {
              destination_coordinates: {
                lat: parseFloat(shipmentForm.destination_lat),
                lng: parseFloat(shipmentForm.destination_lng)
              }
            }
          : {})
      });

      setSuccess('Shipment initiated successfully! Serial logs updated to In Transit.');
      setShipmentForm(prev => ({
        ...prev,
        serial_numbers: '',
        location: '',
        lat: '',
        lng: '',
        destination_location: '',
        destination_lat: '',
        destination_lng: ''
      }));
      setActiveTab('active-shipments');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to dispatch shipment.');
    } finally {
      setLoading(false);
    }
  };

  const handleTransitUpdate = async (shipmentId) => {
    setError(''); setSuccess(''); setLoading(true);
    try {
      const lat = parseFloat(transitUpdate.lat);
      const lng = parseFloat(transitUpdate.lng);
      if (transitUpdate.lat === '' || transitUpdate.lng === '' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new Error('Please click the map, use GPS, or enter Latitude/Longitude coordinates.');
      }
      await api.tracking.updateLocation(shipmentId, {
        location: transitUpdate.location,
        coordinates: { lat, lng }
      });
      setSuccess('Transit coordinates updated on timeline!');
      setTransitUpdate({ location: '', lat: '', lng: '' });
      await loadData();
      // Update selected view
      const updatedShip = shipments.find(s => s.shipment_id === shipmentId);
      if (updatedShip) {
        // Fetch fresh list to update selected
        const freshRes = await api.tracking.getShipments();
        const freshSelected = freshRes.data.find(s => s.shipment_id === shipmentId);
        setSelectedShipment(freshSelected);
      }
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to post transit update.');
    } finally {
      setLoading(false);
    }
  };

  const handleReceiveShipment = async (shipmentId) => {
    setError(''); setSuccess(''); setLoading(true);
    try {
      const lat = parseFloat(receiveForm.lat);
      const lng = parseFloat(receiveForm.lng);
      if (receiveForm.lat === '' || receiveForm.lng === '' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new Error('Please click the map, use GPS, or enter Receipt Latitude/Longitude coordinates.');
      }
      if (user?.role === 'Pharmacy' && !receiveForm.signature_data) {
        throw new Error('Please draw your signature to confirm Pharmacy delivery proof.');
      }
      await api.tracking.receiveShipment(shipmentId, {
        location: receiveForm.location,
        coordinates: { lat, lng },
        ...(receiveForm.signature_data
          ? {
              signature_data: receiveForm.signature_data,
              signed_by: receiveForm.signed_by?.trim() || user?.full_name,
            }
          : {}),
      });
      setSuccess('Cargo custody received and registered successfully!');
      setReceiveForm({ location: '', lat: '', lng: '', signature_data: '', signed_by: '' });
      await loadData();
      setSelectedShipment(null);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to receive shipment.');
    } finally {
      setLoading(false);
    }
  };

  if (!user) return null;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 font-sans">Cargo Handovers & Logistics Tracking</h1>
        <p className="text-sm text-slate-500 mt-1">Dispatches new shipments, tracks in-transit cargo coordinates, and logs custody transfer receipts.</p>
      </div>

      {/* Alerts */}
      {success && <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold">{success}</div>}
      {error && <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">{error}</div>}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        <button
          onClick={() => { setActiveTab('active-shipments'); setSelectedShipment(null); }}
          className={`pb-4 px-4 text-sm font-semibold transition-all cursor-pointer ${activeTab === 'active-shipments' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-slate-500 hover:text-slate-800'}`}
        >
          Active Log Ledger
        </button>
        {user.role !== 'Pharmacy' && (
          <button
            onClick={() => { setActiveTab('dispatch-cargo'); setSelectedShipment(null); }}
            className={`pb-4 px-4 text-sm font-semibold transition-all cursor-pointer ${activeTab === 'dispatch-cargo' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-slate-500 hover:text-slate-800'}`}
          >
            Dispatch Cargo Shipments
          </button>
        )}
      </div>

      {/* Content */}
      {activeTab === 'active-shipments' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Shipment Table */}
          <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 bg-white">
              <h2 className="font-bold text-slate-800 flex items-center gap-2">
                <Truck size={18} className="text-blue-600" />
                Transit Ledger History
              </h2>
            </div>
            {shipments.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm">No shipments logged.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-[#f8fafc] text-[11px] font-bold text-slate-500 border-b border-slate-100 uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-3.5">Shipment ID</th>
                      <th className="px-6 py-3.5">Batch</th>
                      <th className="px-6 py-3.5">Status</th>
                      <th className="px-6 py-3.5 text-right">Route Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {shipments.map((s) => (
                      <tr key={s._id} className={`hover:bg-slate-50/70 transition-colors ${selectedShipment?.shipment_id === s.shipment_id ? 'bg-blue-50/60 border-l-2 border-blue-600' : ''}`}>
                        <td className="px-6 py-4 font-semibold text-slate-900">{s.shipment_id}</td>
                        <td className="px-6 py-4 font-mono text-xs">{s.batch_number}</td>
                        <td className="px-6 py-4">
                          <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${
                            s.status === 'Delivered'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : s.status === 'In Transit'
                              ? 'bg-amber-50 text-amber-700 border-amber-200 pulse-indicator'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}>
                            {s.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => setSelectedShipment(s)}
                            className="text-xs text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                          >
                            Track Path
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Map/Timeline Tracker Sidebar */}
          <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-6">
            <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Map size={18} className="text-blue-600" />
              Route Audit Tracker
            </h3>
            
            {selectedShipment ? (
              <div className="space-y-6">
                <div className="border-b border-slate-100 pb-4 space-y-2">
                  <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Shipment Identification:</div>
                  <div className="text-sm font-bold text-slate-900 truncate">{selectedShipment.shipment_id}</div>
                  <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-500">
                    <span>Batch Number:</span><span className="text-right text-slate-800 font-mono font-semibold">{selectedShipment.batch_number}</span>
                    <span>Total Serials:</span><span className="text-right text-slate-800 font-mono font-semibold">{selectedShipment.serial_numbers.length} units</span>
                    {(selectedShipment.origin_location || selectedShipment.timeline?.[0]?.location) && (
                      <>
                        <span>From:</span>
                        <span className="text-right text-slate-800 font-medium truncate" title={selectedShipment.origin_location || selectedShipment.timeline?.[0]?.location}>
                          {selectedShipment.origin_location || selectedShipment.timeline?.[0]?.location}
                        </span>
                      </>
                    )}
                    {selectedShipment.destination_location && (
                      <>
                        <span>To:</span>
                        <span className="text-right text-emerald-700 font-medium truncate" title={selectedShipment.destination_location}>
                          {selectedShipment.destination_location}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Live GPS Route Map */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">Live Medicine Route Map</div>
                    {selectedShipment.status === 'In Transit' &&
                    user?.role === 'Distributor' &&
                    (selectedShipment.sender_id === user._id || selectedShipment.receiver_id === user._id) ? (
                      <button
                        type="button"
                        onClick={toggleLiveTracking}
                        className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                          liveTracking
                            ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                        }`}
                      >
                        {liveTracking ? 'Stop Live GPS' : 'Start Live GPS'}
                      </button>
                    ) : (
                      selectedShipment.status === 'In Transit' &&
                      user?.role === 'Manufacturer' && (
                        <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          Tracking Only (Distributor operates Live GPS)
                        </span>
                      )
                    )}
                  </div>
                  {liveTracking && liveStatus && (
                    <div className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 font-medium">
                      {liveStatus}
                    </div>
                  )}
                  <GeoMap
                    height="240px"
                    emptyText="No GPS coordinates logged for this shipment."
                    focusPoint={mapFocusPoint}
                    onMapClick={
                      selectedShipment.status === 'In Transit' &&
                      (selectedShipment.receiver_id === user?._id ||
                        (user?.role === 'Distributor' && selectedShipment.sender_id === user?._id))
                        ? handleTrackerMapClick
                        : null
                    }
                    markers={[
                      ...selectedShipment.timeline
                        .filter((ev) => ev.coordinates)
                        .map((ev) => ({
                          lat: ev.coordinates.lat,
                          lng: ev.coordinates.lng,
                          title: `${ev.action} — ${ev.location}`,
                          subtitle: `${ev.actor_name} (${ev.role})`,
                          meta: new Date(ev.timestamp).toLocaleString(),
                          color:
                            ev.action === 'Received'
                              ? '#10b981'
                              : ev.action === 'Shipped'
                              ? '#2563eb'
                              : '#f59e0b',
                        })),
                      ...(selectedShipment.destination_coordinates && selectedShipment.status !== 'Delivered'
                        ? [{
                            lat: selectedShipment.destination_coordinates.lat,
                            lng: selectedShipment.destination_coordinates.lng,
                            title: `Planned Destination — ${selectedShipment.destination_location || 'Recipient'}`,
                            subtitle: 'Expected Delivery Node',
                            color: '#10b981',
                          }]
                        : []),
                      ...(selectedShipment.status === 'In Transit' &&
                      user?.role === 'Distributor' &&
                      (selectedShipment.sender_id === user._id || selectedShipment.receiver_id === user._id) &&
                      transitUpdate.lat !== '' &&
                      transitUpdate.lng !== '' &&
                      Number.isFinite(parseFloat(transitUpdate.lat)) &&
                      Number.isFinite(parseFloat(transitUpdate.lng))
                        ? [{
                            lat: parseFloat(transitUpdate.lat),
                            lng: parseFloat(transitUpdate.lng),
                            title: `Transit Draft — ${transitUpdate.location || 'Selected Point'}`,
                            subtitle: 'Click Publish Transit Update to save',
                            color: '#9333ea',
                          }]
                        : []),
                      ...(selectedShipment.status === 'In Transit' &&
                      selectedShipment.receiver_id === user?._id &&
                      receiveForm.lat !== '' &&
                      receiveForm.lng !== '' &&
                      Number.isFinite(parseFloat(receiveForm.lat)) &&
                      Number.isFinite(parseFloat(receiveForm.lng))
                        ? [{
                            lat: parseFloat(receiveForm.lat),
                            lng: parseFloat(receiveForm.lng),
                            title: `Receipt Draft — ${receiveForm.location || 'Selected Point'}`,
                            subtitle: 'Click Accept Custody to save',
                            color: '#0d9488',
                          }]
                        : []),
                      ...(liveTracking && liveCoords
                        ? [{
                            lat: liveCoords.lat,
                            lng: liveCoords.lng,
                            title: 'Live Device GPS',
                            subtitle: 'Real-time carrier position',
                            color: '#dc2626',
                          }]
                        : []),
                    ]}
                    routePoints={selectedShipment.timeline
                      .filter((ev) => ev.coordinates)
                      .map((ev) => [ev.coordinates.lat, ev.coordinates.lng])}
                    plannedRoute={
                      (selectedShipment.origin_coordinates || selectedShipment.timeline?.[0]?.coordinates) &&
                      selectedShipment.destination_coordinates
                        ? [
                            [
                              (selectedShipment.origin_coordinates || selectedShipment.timeline[0].coordinates).lat,
                              (selectedShipment.origin_coordinates || selectedShipment.timeline[0].coordinates).lng,
                            ],
                            [
                              selectedShipment.destination_coordinates.lat,
                              selectedShipment.destination_coordinates.lng,
                            ],
                          ]
                        : []
                    }
                  />
                  {selectedShipment.status === 'In Transit' &&
                  (selectedShipment.receiver_id === user?._id ||
                    (user?.role === 'Distributor' && selectedShipment.sender_id === user?._id)) && (
                    <p className="text-[10px] text-slate-400">
                      Tip: Click anywhere on the map to auto-fill your {selectedShipment.receiver_id === user?._id ? 'Receipt' : 'Transit'} coordinates &amp; address.
                    </p>
                  )}
                </div>

                {/* Timeline display */}
                <div className="space-y-4">
                  <div className="text-xs text-slate-500 uppercase tracking-wider font-semibold flex items-center gap-1">
                    <Clock size={12} />
                    <span>Chain of Custody Timeline:</span>
                  </div>

                  <div className="relative border-l border-slate-200 ml-2.5 pl-5 space-y-5 py-2">
                    {selectedShipment.timeline.map((event, idx) => (
                      <div key={idx} className="relative">
                        {/* Dot indicator */}
                        <span className={`absolute -left-[26px] top-1.5 w-3 h-3 rounded-full border-2 border-white ${
                          event.action === 'Received' 
                            ? 'bg-emerald-500' 
                            : event.action === 'Shipped' 
                            ? 'bg-blue-600' 
                            : 'bg-amber-500'
                        }`} />
                        <div className="text-xs font-semibold text-slate-900 flex justify-between">
                          <span>{event.action}</span>
                          <span className="text-[9px] text-slate-400 font-normal">{new Date(event.timestamp).toLocaleString()}</span>
                        </div>
                        <div className="text-[10px] text-slate-600 mt-0.5">{event.actor_name} ({event.role})</div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-0.5 mt-0.5">
                          <MapPin size={10} />
                          <span>{event.location} {event.coordinates && `(${event.coordinates.lat.toFixed(4)}, ${event.coordinates.lng.toFixed(4)})`}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Verified Pharmacy Signature Proof (visible to Distributor, Manufacturer & Regulator) */}
                {selectedShipment.delivery_signature && (
                  <div className="bg-emerald-50/70 border border-emerald-200 p-4 rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                        <CheckCircle size={14} className="text-emerald-600" />
                        <span>Verified Pharmacy Delivery Proof</span>
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 bg-white text-emerald-700 border border-emerald-200 rounded-full">
                        Signed Receipt
                      </span>
                    </div>
                    <div className="bg-white border border-emerald-100 rounded-lg p-2 flex items-center justify-center">
                      <img
                        src={selectedShipment.delivery_signature}
                        alt="Pharmacy delivery signature proof"
                        className="max-h-24 object-contain"
                      />
                    </div>
                    <div className="text-[11px] text-emerald-900 flex flex-wrap justify-between gap-1">
                      <span>Signed by: <strong>{selectedShipment.signed_by || 'Pharmacy'}</strong></span>
                      {selectedShipment.signed_at && (
                        <span className="text-[10px] text-emerald-700">{new Date(selectedShipment.signed_at).toLocaleString()}</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Receiver Actions (Distributor accepts from Manufacturer; Pharmacy accepts with Signature) */}
                {selectedShipment.status === 'In Transit' && selectedShipment.receiver_id === user._id && (
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <CheckCircle size={14} className="text-emerald-600" />
                        <span>Execute Custody Acceptance:</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => fillGpsCoordinates(setReceiveForm)}
                        disabled={gpsLoading}
                        className="text-[10px] font-semibold px-2 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
                      >
                        {gpsLoading ? 'Locating...' : 'Use My GPS'}
                      </button>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Receipt Location Name</label>
                        <LocationSearchInput
                          value={receiveForm.location}
                          placeholder="Type city/pharmacy or click map"
                          onChange={(val) => setReceiveForm({ ...receiveForm, location: val })}
                          onSelect={(item) => applyLocationSelection('receive', item)}
                          onError={setError}
                          inputClassName="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                          buttonClassName="px-2.5 py-1.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Latitude</label>
                          <input
                            type="number" step="any" placeholder="Click map or GPS"
                            value={receiveForm.lat}
                            onChange={e => setReceiveForm({...receiveForm, lat: e.target.value})}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Longitude</label>
                          <input
                            type="number" step="any" placeholder="Click map or GPS"
                            value={receiveForm.lng}
                            onChange={e => setReceiveForm({...receiveForm, lng: e.target.value})}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>
                      {user.role === 'Pharmacy' && (
                        <div className="space-y-3 pt-1">
                          <div>
                            <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Receiver / Pharmacist Name</label>
                            <input
                              type="text"
                              placeholder={user.full_name}
                              value={receiveForm.signed_by}
                              onChange={e => setReceiveForm({ ...receiveForm, signed_by: e.target.value })}
                              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <SignaturePad
                            signerName={receiveForm.signed_by || user.full_name}
                            onChange={(sig) => setReceiveForm((prev) => ({ ...prev, signature_data: sig }))}
                          />
                        </div>
                      )}
                      <button
                        onClick={() => handleReceiveShipment(selectedShipment.shipment_id)}
                        disabled={loading}
                        className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                      >
                        {user.role === 'Pharmacy' ? 'Accept & Sign Delivery Proof' : 'Accept Custody'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Transit Updates (Distributor Logistics Only — Manufacturers Track Read-Only) */}
                {selectedShipment.status === 'In Transit' &&
                user.role === 'Distributor' &&
                (selectedShipment.sender_id === user._id || selectedShipment.receiver_id === user._id) && (
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Navigation size={14} className="text-amber-600" />
                        <span>Post Location Transit Log:</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => fillGpsCoordinates(setTransitUpdate)}
                        disabled={gpsLoading}
                        className="text-[10px] font-semibold px-2 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
                      >
                        {gpsLoading ? 'Locating...' : 'Use My GPS'}
                      </button>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Current Transit Point</label>
                        <LocationSearchInput
                          value={transitUpdate.location}
                          placeholder="Type city/toll or click map"
                          onChange={(val) => setTransitUpdate({ ...transitUpdate, location: val })}
                          onSelect={(item) => applyLocationSelection('transit', item)}
                          onError={setError}
                          inputClassName="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                          buttonClassName="px-2.5 py-1.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Latitude</label>
                          <input
                            type="number" step="any" placeholder="Click map or GPS"
                            value={transitUpdate.lat}
                            onChange={e => setTransitUpdate({...transitUpdate, lat: e.target.value})}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Longitude</label>
                          <input
                            type="number" step="any" placeholder="Click map or GPS"
                            value={transitUpdate.lng}
                            onChange={e => setTransitUpdate({...transitUpdate, lng: e.target.value})}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>
                      <button
                        onClick={() => handleTransitUpdate(selectedShipment.shipment_id)}
                        disabled={loading}
                        className="w-full py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                      >
                        Publish Transit Update
                      </button>
                    </div>
                  </div>
                )}

              </div>
            ) : (
              <div className="p-8 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <Info size={16} />
                <span>Select a shipment from the ledger to view geographical path logs and perform transit actions.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'dispatch-cargo' && (
        <div className="p-6 max-w-2xl mx-auto rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-6">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Truck size={20} className="text-blue-600" />
            Dispatch Cargo Shipments
          </h2>
          {partners.length === 0 ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs">
              ⚠️ Logistics Halt: There are no verified, approved recipient nodes registered in your matching role channel.
            </div>
          ) : (
            <form onSubmit={handleCreateShipment} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Select Production Batch</label>
                  <select
                    value={shipmentForm.batch_number}
                    onChange={e => setShipmentForm({...shipmentForm, batch_number: e.target.value})}
                    className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 cursor-pointer"
                  >
                    {batches.map(b => <option key={b._id} value={b.batch_number}>{b.batch_number} ({b.medicine_sku})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Recipient Partner Node</label>
                  <select
                    value={shipmentForm.receiver_id}
                    onChange={e => setShipmentForm({...shipmentForm, receiver_id: e.target.value})}
                    className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 cursor-pointer"
                  >
                    {partners.map(p => <option key={p._id} value={p._id}>{p.full_name} ({p.organization || 'N/A'})</option>)}
                  </select>
                </div>
              </div>

              {/* Interactive From & To Map Picker */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Pick From &amp; To Locations Directly on Map</span>
                    <span className="text-[10px] text-slate-500">Choose pin mode below, then click anywhere on the map to fill coordinates &amp; address.</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPickMode('origin')}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                        pickMode === 'origin'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Pick From (Origin)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickMode('destination')}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                        pickMode === 'destination'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Pick To (Destination)
                    </button>
                  </div>
                </div>

                <GeoMap
                  height="250px"
                  focusPoint={mapFocusPoint}
                  onMapClick={handleDispatchMapClick}
                  markers={[
                    ...(shipmentForm.lat !== '' &&
                    shipmentForm.lng !== '' &&
                    Number.isFinite(parseFloat(shipmentForm.lat)) &&
                    Number.isFinite(parseFloat(shipmentForm.lng))
                      ? [{
                          lat: parseFloat(shipmentForm.lat),
                          lng: parseFloat(shipmentForm.lng),
                          title: `From: ${shipmentForm.location || 'Origin'}`,
                          subtitle: 'Dispatch Origin',
                          color: '#2563eb',
                        }]
                      : []),
                    ...(shipmentForm.destination_lat !== '' &&
                    shipmentForm.destination_lng !== '' &&
                    Number.isFinite(parseFloat(shipmentForm.destination_lat)) &&
                    Number.isFinite(parseFloat(shipmentForm.destination_lng))
                      ? [{
                          lat: parseFloat(shipmentForm.destination_lat),
                          lng: parseFloat(shipmentForm.destination_lng),
                          title: `To: ${shipmentForm.destination_location || 'Destination'}`,
                          subtitle: 'Planned Destination',
                          color: '#10b981',
                        }]
                      : []),
                  ]}
                  plannedRoute={
                    shipmentForm.lat !== '' &&
                    shipmentForm.lng !== '' &&
                    shipmentForm.destination_lat !== '' &&
                    shipmentForm.destination_lng !== '' &&
                    Number.isFinite(parseFloat(shipmentForm.lat)) &&
                    Number.isFinite(parseFloat(shipmentForm.lng)) &&
                    Number.isFinite(parseFloat(shipmentForm.destination_lat)) &&
                    Number.isFinite(parseFloat(shipmentForm.destination_lng))
                      ? [
                          [parseFloat(shipmentForm.lat), parseFloat(shipmentForm.lng)],
                          [parseFloat(shipmentForm.destination_lat), parseFloat(shipmentForm.destination_lng)],
                        ]
                      : []
                  }
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl border border-blue-100 bg-blue-50/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">From (Origin Dispatch)</span>
                    <button
                      type="button"
                      onClick={() => fillGpsCoordinates(setShipmentForm)}
                      disabled={gpsLoading}
                      className="text-[10px] font-semibold px-2 py-1 bg-white text-blue-700 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
                    >
                      {gpsLoading ? 'Detecting...' : 'Use My GPS'}
                    </button>
                  </div>
                  <LocationSearchInput
                    value={shipmentForm.location}
                    required
                    placeholder="Type city/pharmacy or pick on map"
                    onChange={(val) => setShipmentForm({ ...shipmentForm, location: val })}
                    onSelect={(item) => applyLocationSelection('origin', item)}
                    onError={setError}
                    inputClassName="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                    buttonClassName="px-2.5 py-2 text-[10px] font-semibold bg-white hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg cursor-pointer"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9px] font-bold text-slate-500 mb-1 uppercase">From Lat</label>
                      <input
                        type="number" step="any" required placeholder="Click map or GPS"
                        value={shipmentForm.lat}
                        onChange={e => setShipmentForm({...shipmentForm, lat: e.target.value})}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-bold text-slate-500 mb-1 uppercase">From Lng</label>
                      <input
                        type="number" step="any" required placeholder="Click map or GPS"
                        value={shipmentForm.lng}
                        onChange={e => setShipmentForm({...shipmentForm, lng: e.target.value})}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-emerald-100 bg-emerald-50/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">To (Destination Node)</span>
                    {shipmentForm.destination_lat !== '' && (
                      <button
                        type="button"
                        onClick={() => setShipmentForm(prev => ({ ...prev, destination_location: '', destination_lat: '', destination_lng: '' }))}
                        className="text-[10px] font-semibold px-2 py-0.5 bg-white text-slate-500 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <LocationSearchInput
                    value={shipmentForm.destination_location}
                    placeholder="Type city/pharmacy or pick on map"
                    onChange={(val) => setShipmentForm({ ...shipmentForm, destination_location: val })}
                    onSelect={(item) => applyLocationSelection('destination', item)}
                    onError={setError}
                    inputClassName="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                    buttonClassName="px-2.5 py-2 text-[10px] font-semibold bg-white hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg cursor-pointer"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9px] font-bold text-slate-500 mb-1 uppercase">To Lat</label>
                      <input
                        type="number" step="any" placeholder="e.g. 28.7041"
                        value={shipmentForm.destination_lat}
                        onChange={e => setShipmentForm({...shipmentForm, destination_lat: e.target.value})}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-bold text-slate-500 mb-1 uppercase">To Lng</label>
                      <input
                        type="number" step="any" placeholder="e.g. 77.1025"
                        value={shipmentForm.destination_lng}
                        onChange={e => setShipmentForm({...shipmentForm, destination_lng: e.target.value})}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                  Units Serial Numbers (One per line or comma-separated)
                </label>
                <textarea
                  rows="5" required
                  placeholder="e.g.&#13;MC-SKU-ASP-500-B-ASP-001-0001&#13;MC-SKU-ASP-500-B-ASP-001-0002"
                  value={shipmentForm.serial_numbers}
                  onChange={e => setShipmentForm({...shipmentForm, serial_numbers: e.target.value})}
                  className="w-full px-4 py-2.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 font-mono resize-none"
                />
                <span className="text-[10px] text-slate-500 leading-none mt-1.5 block">
                  Verify copy-pasted codes exactly match the serialization numbers registered in the batch.
                </span>
              </div>

              <button
                type="submit" disabled={loading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 font-semibold text-white text-sm rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
              >
                {loading ? 'Processing dispatch order...' : 'Dispatch Shipment to Route'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};

export default SupplyChainTracking;
