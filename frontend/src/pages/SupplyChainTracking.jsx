import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { realtimeClient } from '../services/realtime';
import { 
  Truck, ArrowRight, CheckCircle, Navigation, MapPin, 
  Map, Clock, Info, ShieldCheck, ChevronDown, ChevronUp
} from 'lucide-react';

const SupplyChainTracking = () => {
  const [user, setUser] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [partners, setPartners] = useState([]);
  const [batches, setBatches] = useState([]);
  
  // Tab control
  const [activeTab, setActiveTab] = useState('active-shipments');
  const [selectedShipment, setSelectedShipment] = useState(null);

  // New Shipment Form State
  const [shipmentForm, setShipmentForm] = useState({
    batch_number: '',
    receiver_id: '',
    serial_numbers: '',
    location: '',
    lat: 19.0760,
    lng: 72.8777
  });

  // Transit Update Form State
  const [transitUpdate, setTransitUpdate] = useState({
    location: '',
    lat: 22.5726,
    lng: 88.3639,
    transit_temp_anomaly: false
  });

  // Receive Cargo Form State
  const [receiveForm, setReceiveForm] = useState({
    location: '',
    lat: 28.7041,
    lng: 77.1025
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadData = useCallback(async () => {
    try {
      const userString = localStorage.getItem('user');
      if (!userString) return;
      const loggedUser = JSON.parse(userString);
      setUser(loggedUser);

      // Fetch Shipments
      const shipRes = await api.tracking.getShipments();
      setShipments(shipRes.data);

      // Fetch recipient directory
      let targetRole = '';
      if (loggedUser.role === 'Manufacturer') targetRole = 'Distributor';
      else if (loggedUser.role === 'Distributor') targetRole = 'Pharmacy';

      if (targetRole) {
        const partnerRes = await api.auth.getPartners(targetRole);
        setPartners(partnerRes.data);
        if (partnerRes.data.length > 0) {
          setShipmentForm(prev => ({ ...prev, receiver_id: prev.receiver_id || partnerRes.data[0]._id }));
        }
      }

      // Fetch Batches to select from
      const batchRes = await api.medicine.getBatches();
      setBatches(batchRes.data);
      if (batchRes.data.length > 0) {
        setShipmentForm(prev => ({ ...prev, batch_number: prev.batch_number || batchRes.data[0].batch_number }));
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadData();
    const unsub = realtimeClient.subscribe((event) => {
      if (['SHIPMENT_CREATED', 'SHIPMENT_UPDATED', 'SHIPMENT_RECEIVED', 'BATCH_RECALLED'].includes(event.type)) {
        loadData();
      }
    });
    return unsub;
  }, [loadData]);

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

      await api.tracking.createShipment({
        batch_number: shipmentForm.batch_number,
        receiver_id: shipmentForm.receiver_id,
        serial_numbers: serialsList,
        location: shipmentForm.location,
        coordinates: {
          lat: parseFloat(shipmentForm.lat),
          lng: parseFloat(shipmentForm.lng)
        }
      });

      setSuccess('Shipment initiated successfully! Serial logs updated to In Transit.');
      setShipmentForm(prev => ({ ...prev, serial_numbers: '', location: '' }));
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
      await api.tracking.updateLocation(shipmentId, {
        location: transitUpdate.location,
        coordinates: {
          lat: parseFloat(transitUpdate.lat),
          lng: parseFloat(transitUpdate.lng)
        },
        transit_temp_anomaly: transitUpdate.transit_temp_anomaly
      });
      setSuccess('Transit coordinates updated on timeline!');
      setTransitUpdate({ location: '', lat: 22.5726, lng: 88.3639, transit_temp_anomaly: false });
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
      setError(err.response?.data?.detail || 'Failed to post transit update.');
    } finally {
      setLoading(false);
    }
  };

  const handleReceiveShipment = async (shipmentId) => {
    setError(''); setSuccess(''); setLoading(true);
    try {
      await api.tracking.receiveShipment(shipmentId, {
        location: receiveForm.location,
        coordinates: {
          lat: parseFloat(receiveForm.lat),
          lng: parseFloat(receiveForm.lng)
        }
      });
      setSuccess('Cargo custody received and registered successfully!');
      setReceiveForm({ location: '', lat: 28.7041, lng: 77.1025 });
      await loadData();
      setSelectedShipment(null);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to receive shipment.');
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
                  </div>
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

                {/* Receiver Actions */}
                {selectedShipment.status === 'In Transit' && selectedShipment.receiver_id === user._id && (
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-4">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <CheckCircle size={14} className="text-emerald-600" />
                      <span>Execute Custody Acceptance:</span>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Receipt Location Name</label>
                        <input
                          type="text" placeholder="e.g. Pharmacy Store Shelf, Delhi"
                          value={receiveForm.location}
                          onChange={e => setReceiveForm({...receiveForm, location: e.target.value})}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Latitude</label>
                          <input
                            type="number" step="any"
                            value={receiveForm.lat}
                            onChange={e => setReceiveForm({...receiveForm, lat: parseFloat(e.target.value) || 0.0})}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Longitude</label>
                          <input
                            type="number" step="any"
                            value={receiveForm.lng}
                            onChange={e => setReceiveForm({...receiveForm, lng: parseFloat(e.target.value) || 0.0})}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>
                      <button
                        onClick={() => handleReceiveShipment(selectedShipment.shipment_id)}
                        disabled={loading}
                        className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                      >
                        Accept Custody
                      </button>
                    </div>
                  </div>
                )}

                {/* Transit Updates (Sender Actions) */}
                {selectedShipment.status === 'In Transit' && selectedShipment.sender_id === user._id && (
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-4">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Navigation size={14} className="text-amber-600" />
                      <span>Post Location Transit Log:</span>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Current Transit Point</label>
                        <input
                          type="text" placeholder="e.g. Nagpur Highway toll station"
                          value={transitUpdate.location}
                          onChange={e => setTransitUpdate({...transitUpdate, location: e.target.value})}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Latitude</label>
                          <input
                            type="number" step="any"
                            value={transitUpdate.lat}
                            onChange={e => setTransitUpdate({...transitUpdate, lat: parseFloat(e.target.value) || 0.0})}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase">Longitude</label>
                          <input
                            type="number" step="any"
                            value={transitUpdate.lng}
                            onChange={e => setTransitUpdate({...transitUpdate, lng: parseFloat(e.target.value) || 0.0})}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between p-2 bg-white border border-slate-200 rounded-lg">
                        <span className="text-[10px] text-slate-600 font-semibold uppercase">Cold-Chain Temp Violation?</span>
                        <input
                          type="checkbox"
                          checked={transitUpdate.transit_temp_anomaly}
                          onChange={e => setTransitUpdate({...transitUpdate, transit_temp_anomaly: e.target.checked})}
                          className="w-4 h-4 text-red-600 rounded border-slate-300 cursor-pointer"
                        />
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

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Dispatch Location Name</label>
                <input
                  type="text" required placeholder="e.g. PharmaCorp Manufacturing Shed-1, Mumbai"
                  value={shipmentForm.location}
                  onChange={e => setShipmentForm({...shipmentForm, location: e.target.value})}
                  className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Latitude Coordinate</label>
                  <input
                    type="number" step="any" required
                    value={shipmentForm.lat}
                    onChange={e => setShipmentForm({...shipmentForm, lat: parseFloat(e.target.value) || 0.0})}
                    className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Longitude Coordinate</label>
                  <input
                    type="number" step="any" required
                    value={shipmentForm.lng}
                    onChange={e => setShipmentForm({...shipmentForm, lng: parseFloat(e.target.value) || 0.0})}
                    className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                  />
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
