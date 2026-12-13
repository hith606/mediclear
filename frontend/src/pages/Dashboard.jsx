import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getCachedData, setCachedData } from '../services/api';
import { 
  Users, Layers, AlertCircle, TrendingUp, Check, X,
  Clock, ShieldAlert, Award, FileText, Download, QrCode,
  ShieldCheck, Search, Filter, Gauge, ClipboardCheck
} from 'lucide-react';

const Dashboard = () => {
  const [user] = useState(() => {
    try {
      const s = localStorage.getItem('user');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
  const cacheKey = user ? `dashboard:${user.username}` : 'dashboard:anon';
  const cached = getCachedData(cacheKey);

  const [stats, setStats] = useState(() => cached?.stats ?? null);
  const [pendingUsers, setPendingUsers] = useState(() => cached?.pendingUsers ?? []);
  const [activityLogs, setActivityLogs] = useState(() => cached?.activityLogs ?? []);
  const [batches, setBatches] = useState(() => cached?.batches ?? []);
  const [shipments, setShipments] = useState(() => cached?.shipments ?? []);
  const [loading, setLoading] = useState(() => !cached);
  const [actionLoading, setActionLoading] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');

  const fetchData = async () => {
    if (!user) return;
    if (!getCachedData(cacheKey)) {
      setLoading(true);
    }
    try {
      if (user.role === 'Regulatory Authority') {
        const [logsRes, statsRes, pendingRes] = await Promise.all([
          api.auth.getActivityLogs(),
          api.regulatory.getStats(),
          api.auth.getPending(),
        ]);
        setActivityLogs(logsRes.data);
        setStats(statsRes.data);
        setPendingUsers(pendingRes.data);
        setCachedData(cacheKey, {
          activityLogs: logsRes.data,
          stats: statsRes.data,
          pendingUsers: pendingRes.data,
        });
      } else if (user.role === 'Manufacturer') {
        const [logsRes, batchesRes] = await Promise.all([
          api.auth.getActivityLogs(),
          api.medicine.getBatches(),
        ]);
        setActivityLogs(logsRes.data);
        setBatches(batchesRes.data);
        setCachedData(cacheKey, {
          activityLogs: logsRes.data,
          batches: batchesRes.data,
        });
      } else if (['Distributor', 'Pharmacy'].includes(user.role)) {
        const [logsRes, shipmentsRes] = await Promise.all([
          api.auth.getActivityLogs(),
          api.tracking.getShipments(),
        ]);
        setActivityLogs(logsRes.data);
        setShipments(shipmentsRes.data);
        setCachedData(cacheKey, {
          activityLogs: logsRes.data,
          shipments: shipmentsRes.data,
        });
      } else {
        const logsRes = await api.auth.getActivityLogs();
        setActivityLogs(logsRes.data);
        setCachedData(cacheKey, { activityLogs: logsRes.data });
      }
    } catch (err) {
      console.error("Dashboard load error: ", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [user]);

  const handleApprove = async (userId, approve) => {
    setActionLoading(true);
    try {
      await api.auth.approve(userId, approve);
      // Re-fetch pending users
      const pendingRes = await api.auth.getPending();
      setPendingUsers(pendingRes.data);
      
      const statsRes = await api.regulatory.getStats();
      setStats(statsRes.data);
    } catch (err) {
      alert("Action failed: " + (err.response?.data?.detail || err.message));
    } finally {
      setActionLoading(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  // 1. Pending Approval Lobby View
  if (user.role !== 'Consumer' && user.role !== 'Regulatory Authority' && user.status === 'Pending Approval') {
    return (
      <div className="max-w-2xl mx-auto mt-12 p-8 rounded-2xl bg-white border border-amber-200 text-center shadow-sm">
        <div className="inline-flex p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-600 mb-6">
          <Clock size={40} className="animate-pulse" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 font-sans">Verification in Progress</h1>
        <p className="text-sm text-slate-600 mt-3 leading-relaxed">
          Welcome to the MediClear network, <strong className="text-slate-900">{user.full_name}</strong>. 
          Your request to operate as a verified <strong className="text-slate-900">{user.role}</strong> node has been received 
          and is currently queued in the national approval registry.
        </p>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 my-6 text-left space-y-2">
          <div className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Node Registry Parameters:</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <span className="text-slate-500">Node Operator:</span><span className="text-slate-900 font-medium text-right">{user.username}</span>
            <span className="text-slate-500">Organization:</span><span className="text-slate-900 font-medium text-right">{user.organization}</span>
            <span className="text-slate-500">Email Address:</span><span className="text-slate-900 font-medium text-right">{user.email}</span>
            <span className="text-slate-500">Approval Status:</span><span className="text-amber-600 text-right font-semibold">{user.status}</span>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          We will contact you via email once the compliance review is finalized. Standard clearance time takes 1-2 hours.
        </p>
      </div>
    );
  }

  const isConsumer = user?.role === 'Consumer';

  const filteredLogs = activityLogs.filter(l => 
    l.username?.toLowerCase().includes(filterQuery.toLowerCase()) ||
    l.role?.toLowerCase().includes(filterQuery.toLowerCase()) ||
    l.action?.toLowerCase().includes(filterQuery.toLowerCase()) ||
    l.details?.toLowerCase().includes(filterQuery.toLowerCase())
  );

  const getActionChipClass = (action) => {
    const act = action?.toUpperCase() || '';
    if (act.includes('LOGIN')) {
      return 'bg-blue-50 text-blue-600 border border-blue-100 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider font-sans';
    }
    if (act.includes('HANDSHAKE') || act.includes('INTEGRITY') || act.includes('CHECK') || act.includes('RECEIVE')) {
      return 'bg-emerald-50 text-emerald-600 border border-emerald-100 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider font-sans';
    }
    if (act.includes('UPDATE') || act.includes('CREATE') || act.includes('SHIP')) {
      return 'bg-amber-50 text-amber-700 border border-amber-100 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider font-sans';
    }
    return 'bg-slate-50 text-slate-600 border border-slate-100 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider font-sans';
  };

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <div>
        <h1 className="text-2xl font-extrabold font-sans tracking-tight text-slate-900">
          Operational Control Panel
        </h1>
        <p className="text-sm mt-1 text-slate-500">
          Hello, {user.full_name} ({user.role}) • {isConsumer ? 'Node status active and logging in real-time.' : 'Node status active.'}
        </p>
      </div>

      {/* 2. REGULATOR VIEW */}
      {user.role === 'Regulatory Authority' && stats && (
        <>
          {/* Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center gap-5">
              <div className="p-3.5 bg-blue-50 rounded-xl text-blue-600 border border-blue-100"><Users size={24} /></div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">System Nodes</p>
                <h3 className="text-2xl font-bold text-slate-900 mt-1">{stats.total_users}</h3>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center gap-5">
              <div className="p-3.5 bg-emerald-50 rounded-xl text-emerald-600 border border-emerald-100"><Layers size={24} /></div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Batches</p>
                <h3 className="text-2xl font-bold text-slate-900 mt-1">{stats.total_batches}</h3>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center gap-5">
              <div className="p-3.5 bg-red-50 rounded-xl text-red-600 border border-red-100"><AlertCircle size={24} /></div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Recalls</p>
                <h3 className="text-2xl font-bold text-red-600 mt-1">{stats.active_recalls}</h3>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center gap-5">
              <div className="p-3.5 bg-amber-50 rounded-xl text-amber-600 border border-amber-100"><TrendingUp size={24} /></div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">AI Anomaly Rate</p>
                <h3 className="text-2xl font-bold text-amber-600 mt-1">{stats.anomaly_rate}%</h3>
              </div>
            </div>
          </div>

          {/* Pending Approval Table */}
          {pendingUsers.length > 0 && (
            <div className="rounded-2xl bg-white border border-amber-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-amber-100 bg-amber-50/50 flex items-center gap-3">
                <ShieldAlert className="text-amber-600" size={18} />
                <h2 className="font-bold text-slate-800">Pending Partner Profile Approvals</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-[#f8fafc] text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200/80">
                    <tr>
                      <th className="px-6 py-3.5">Full Name</th>
                      <th className="px-6 py-3.5">Requested Role</th>
                      <th className="px-6 py-3.5">Organization</th>
                      <th className="px-6 py-3.5">Email</th>
                      <th className="px-6 py-3.5 text-right">Verification Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {pendingUsers.map((p) => (
                      <tr key={p._id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-4 font-semibold text-slate-900">{p.full_name}</td>
                        <td className="px-6 py-4">{p.role}</td>
                        <td className="px-6 py-4">{p.organization}</td>
                        <td className="px-6 py-4">{p.email}</td>
                        <td className="px-6 py-4 text-right flex justify-end gap-2">
                          <button
                            onClick={() => handleApprove(p._id, true)}
                            disabled={actionLoading}
                            className="p-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-600 hover:bg-emerald-100 active:bg-emerald-200 transition-colors cursor-pointer"
                            title="Approve Node"
                          >
                            <Check size={16} />
                          </button>
                          <button
                            onClick={() => handleApprove(p._id, false)}
                            disabled={actionLoading}
                            className="p-1.5 bg-red-50 border border-red-200 rounded-lg text-red-600 hover:bg-red-100 active:bg-red-200 transition-colors cursor-pointer"
                            title="Reject Node"
                          >
                            <X size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* 3. MANUFACTURER VIEW */}
      {user.role === 'Manufacturer' && (
        <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-white">
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <Layers size={18} className="text-blue-600" />
              Registered Manufacturing Batches
            </h2>
            <Link to="/batches" className="text-xs font-semibold px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors shadow-sm">
              + New Batch
            </Link>
          </div>
          {batches.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">No batches registered. Click "+ New Batch" to serialize inventory.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-[#f8fafc] text-[11px] font-bold text-slate-500 border-b border-slate-100 uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-3.5">Batch Number</th>
                    <th className="px-6 py-3.5">Drug SKU</th>
                    <th className="px-6 py-3.5">Units</th>
                    <th className="px-6 py-3.5">Mfg Date</th>
                    <th className="px-6 py-3.5">Expiry Date</th>
                    <th className="px-6 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {batches.map((b) => (
                    <tr key={b._id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-900">
                        <Link to={`/batches/${b.batch_number}`} className="hover:underline text-blue-600 flex items-center gap-1.5">
                          <QrCode size={14} />
                          {b.batch_number}
                        </Link>
                      </td>
                      <td className="px-6 py-4">{b.medicine_sku}</td>
                      <td className="px-6 py-4">{b.quantity}</td>
                      <td className="px-6 py-4">{b.manufacture_date.split('T')[0]}</td>
                      <td className="px-6 py-4">{b.expiry_date.split('T')[0]}</td>
                      <td className="px-6 py-4">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          b.status === 'Active' 
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}>
                          {b.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. DISTRIBUTOR / PHARMACY VIEW */}
      {['Distributor', 'Pharmacy'].includes(user.role) && (
        <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-white">
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <Clock size={18} className="text-blue-600" />
              Incoming and Outgoing Cargo Shipments
            </h2>
            <Link to="/logistics" className="text-xs font-semibold px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors shadow-sm">
              Cargo Dispatch Portal
            </Link>
          </div>
          {shipments.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">No shipments logged. Access the Cargo Dispatch Portal to execute routes.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-[#f8fafc] text-[11px] font-bold text-slate-500 border-b border-slate-100 uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-3.5">Shipment ID</th>
                    <th className="px-6 py-3.5">Batch</th>
                    <th className="px-6 py-3.5">Serialized Items</th>
                    <th className="px-6 py-3.5">Created</th>
                    <th className="px-6 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {shipments.map((s) => (
                    <tr key={s._id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-900">{s.shipment_id}</td>
                      <td className="px-6 py-4">{s.batch_number}</td>
                      <td className="px-6 py-4">{s.serial_numbers.length} units</td>
                      <td className="px-6 py-4">{s.created_at.split('T')[0]}</td>
                      <td className="px-6 py-4">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          s.status === 'Delivered'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : s.status === 'In Transit'
                            ? 'bg-amber-50 text-amber-700 border-amber-200 pulse-indicator'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}>
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Activity Logs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden mt-6">
        {/* Table Panel Header */}
        <div className="px-6 py-5 border-b border-slate-100 bg-white">
          <h2 className="font-bold text-slate-800 flex items-center gap-2.5 text-base">
            <Award size={18} className="text-blue-600" />
            Audit ledger updates (Activity Log)
          </h2>
        </div>

        {/* Table Content */}
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">No activity logs found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f8fafc] text-[11px] font-extrabold text-slate-400 border-b border-slate-100 uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-4">Operator</th>
                  <th className="px-6 py-4">Action Code</th>
                  <th className="px-6 py-4">Details</th>
                  <th className="px-6 py-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans text-xs">
                {filteredLogs.slice(0, 10).map((l) => (
                  <tr key={l._id} className="hover:bg-slate-50/70 transition-colors bg-white">
                    <td className="px-6 py-4 font-bold text-slate-800">{l.username} ({l.role})</td>
                    <td className="px-6 py-4">
                      <span className={getActionChipClass(l.action)}>{l.action}</span>
                    </td>
                    <td className="px-6 py-4 text-slate-600 max-w-sm truncate">{l.details}</td>
                    <td className="px-6 py-4 text-right text-slate-500 font-medium">
                      {new Date(l.timestamp).toLocaleString(undefined, {
                        year: 'numeric',
                        month: 'numeric',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: true
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
