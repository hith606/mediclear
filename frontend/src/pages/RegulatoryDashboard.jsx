import React, { useState, useEffect } from 'react';
import { api, getCachedData, setCachedData } from '../services/api';
import GeoMap from '../components/GeoMap';
import { 
  ShieldAlert, AlertTriangle, AlertCircle, FileText, Download, 
  Map, TrendingUp, BarChart as ChartIcon, Search
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, 
  ResponsiveContainer, PieChart, Pie, Cell 
} from 'recharts';

const COLORS = ['#10b981', '#ef4444'];

const RegulatoryDashboard = () => {
  const cached = getCachedData('regulatory:dashboard');
  const [stats, setStats] = useState(() => cached?.stats ?? null);
  const [highRisk, setHighRisk] = useState(() => cached?.highRisk ?? []);
  const [mapPoints, setMapPoints] = useState(() => cached?.mapPoints ?? []);
  const [chartData, setChartData] = useState(() => cached?.chartData ?? null);
  const [recallBatchNum, setRecallBatchNum] = useState('');
  
  const [loading, setLoading] = useState(() => !cached);
  const [recallLoading, setRecallLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    if (!getCachedData('regulatory:dashboard')) {
      setLoading(true);
    }
    try {
      const [statsRes, riskRes, mapRes, chartRes] = await Promise.all([
        api.regulatory.getStats(),
        api.regulatory.getHighRisk(),
        api.regulatory.getMapPoints(),
        api.regulatory.getStatistics(),
      ]);
      setStats(statsRes.data);
      setHighRisk(riskRes.data);
      setMapPoints(mapRes.data);
      setChartData(chartRes.data);
      setCachedData('regulatory:dashboard', {
        stats: statsRes.data,
        highRisk: riskRes.data,
        mapPoints: mapRes.data,
        chartData: chartRes.data,
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRecallSubmit = async (e) => {
    e.preventDefault();
    if (!recallBatchNum) return;
    setError(''); setSuccess(''); setRecallLoading(true);
    try {
      const res = await api.regulatory.recallBatch(recallBatchNum);
      setSuccess(res.data.message);
      setRecallBatchNum('');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to issue recall order.');
    } finally {
      setRecallLoading(false);
    }
  };

  const handleExportPDF = () => {
    const url = api.regulatory.getPDFExportUrl();
    // Open in a new tab or trigger direct download window
    window.open(url, '_blank');
  };

  if (loading || !chartData) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 font-sans">National Recall & Auditing System</h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitors pharmaceutical manufacturers, executes bulk recall mandates, and reviews AI outlier metrics.
          </p>
        </div>
        <button
          onClick={handleExportPDF}
          className="flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-blue-600 text-sm font-semibold rounded-xl transition-all shadow-sm cursor-pointer"
        >
          <Download size={16} />
          <span>Export Audit PDF</span>
        </button>
      </div>

      {/* Alert panels */}
      {success && <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold">{success}</div>}
      {error && <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Statistics Charts */}
        <div className="lg:col-span-2 p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-6">
          <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <ChartIcon size={20} className="text-blue-600" />
            Supply Chain Verification Metrics
          </h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Pie Chart: Ratio */}
            <div className="space-y-3">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block text-center">Scan Authenticity Ratio</span>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData.scan_ratio}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {chartData.scan_ratio.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', color: '#1e293b', borderRadius: '12px', boxShadow: '0 4px 12px rgba(15,23,42,0.08)' }} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Bar Chart: Trends */}
            <div className="space-y-3">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block text-center">Monthly Scan Trends</span>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.monthly_trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', color: '#1e293b', borderRadius: '12px', boxShadow: '0 4px 12px rgba(15,23,42,0.08)' }} />
                    <Legend />
                    <Bar dataKey="authentic" fill="#10b981" name="Authentic" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="suspicious" fill="#ef4444" name="Anomalous" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>

        {/* Recall Trigger Tool */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col justify-between">
          <div className="space-y-5">
            <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <ShieldAlert size={20} className="text-red-600" />
              Automated Recall System
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Instantly blacklist a drug batch by its serialization number. 
              Executing a recall immediately invalidates consumer lookup scans and dispatches automated alerts to all logistic nodes holding inventory of the batch.
            </p>
          </div>

          <form onSubmit={handleRecallSubmit} className="space-y-4 mt-6">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Enter Target Batch Number</label>
              <input
                type="text" required placeholder="e.g. B-ASP-001"
                value={recallBatchNum}
                onChange={e => setRecallBatchNum(e.target.value)}
                className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500/20 text-center font-mono"
              />
            </div>

            <button
              type="submit" disabled={recallLoading}
              className="w-full py-2.5 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-sm font-semibold rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
            >
              {recallLoading ? 'Publishing Recall Alerts...' : 'Execute Recall Mandate'}
            </button>
          </form>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* High Risk Suppliers List */}
        <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 bg-white">
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <AlertTriangle size={18} className="text-amber-500" />
              Supplier Risk Rating Matrix
            </h2>
          </div>
          {highRisk.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">All registered suppliers operating within safe standard thresholds.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-[#f8fafc] text-[11px] font-bold text-slate-500 border-b border-slate-100 uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-3.5">Manufacturer</th>
                    <th className="px-6 py-3.5">Registered Batches</th>
                    <th className="px-6 py-3.5">Recalls logged</th>
                    <th className="px-6 py-3.5">Incident Rate</th>
                    <th className="px-6 py-3.5">Risk Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {highRisk.map((r) => (
                    <tr key={r.manufacturer_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-900">{r.manufacturer_name}</div>
                        <div className="text-[10px] text-slate-500">{r.organization}</div>
                      </td>
                      <td className="px-6 py-4">{r.total_batches}</td>
                      <td className="px-6 py-4 text-red-600 font-semibold">{r.recall_count}</td>
                      <td className="px-6 py-4">{r.recall_rate}%</td>
                      <td className="px-6 py-4">
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded border ${
                          r.risk_status === 'High Risk'
                            ? 'bg-red-50 text-red-700 border-red-200 pulse-indicator'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          {r.risk_status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Counterfeiting Geolocation Incident Log */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Map size={18} className="text-blue-600" />
              Incident Geolocation Feed
            </h3>
            <p className="text-xs text-slate-500">
              Real-time map & feed of suspicious verification logs and reported counterfeit GPS coordinates.
            </p>

            <GeoMap
              height="210px"
              emptyText="No incident GPS coordinates logged yet."
              markers={mapPoints
                .filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number')
                .map((p) => ({
                  lat: p.latitude,
                  lng: p.longitude,
                  title: `${p.medicine_name} (${p.risk_level})`,
                  subtitle: p.location_name,
                  meta: `${p.serial_number} • ${new Date(p.created_at).toLocaleDateString()}`,
                  color: p.risk_level === 'Critical' ? '#dc2626' : '#f59e0b',
                }))}
            />

            <div className="space-y-3 max-h-[240px] overflow-y-auto pr-1">
              {mapPoints.map((point) => (
                <div key={point.report_id} className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-slate-900">{point.medicine_name}</span>
                    <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${
                      point.risk_level === 'Critical' 
                        ? 'bg-red-50 text-red-700 border-red-200' 
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {point.risk_level}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-600">Location: {point.location_name}</div>
                  <div className="text-[9px] text-slate-500 flex justify-between font-mono">
                    <span>Coords: {point.latitude?.toFixed(4)}, {point.longitude?.toFixed(4)}</span>
                    <span>{new Date(point.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
              {mapPoints.length === 0 && (
                <div className="text-center text-xs text-slate-400 py-6">No incident points logged.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RegulatoryDashboard;
