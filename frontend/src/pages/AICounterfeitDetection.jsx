import React, { useState, useEffect } from 'react';
import { api, getCachedData, setCachedData } from '../services/api';
import { Sparkles, ShieldAlert, Cpu, Calculator, AlertTriangle, AlertCircle } from 'lucide-react';

const AICounterfeitDetection = () => {
  const cachedAnomalies = getCachedData('ai:anomalies');
  const [anomalies, setAnomalies] = useState(() => cachedAnomalies ?? []);
  const [loading, setLoading] = useState(() => !cachedAnomalies);

  // Risk Calculator State
  const [calcForm, setCalcForm] = useState({
    supplier_rating: 95,
    price_discrepancy_percent: 5,
    transit_temp_anomaly: false,
    failed_scans: 0
  });
  const [calcResult, setCalcResult] = useState(null);
  const [calcLoading, setCalcLoading] = useState(false);

  const loadData = async () => {
    if (!getCachedData('ai:anomalies')) {
      setLoading(true);
    }
    try {
      const res = await api.ai.getAnomalies();
      setAnomalies(res.data);
      setCachedData('ai:anomalies', res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCalculateRisk = async (e) => {
    e.preventDefault();
    setCalcLoading(true);
    setCalcResult(null);
    try {
      const res = await api.ai.predictRisk(calcForm);
      setCalcResult(res.data);
    } catch (err) {
      alert("Failed to compute risk: " + (err.response?.data?.detail || err.message));
    } finally {
      setCalcLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 font-sans">AI Counterfeit Detection Center</h1>
        <p className="text-sm text-slate-500 mt-1">
          Reviews Isolation Forest alerts on scan history and runs predictive Random Forest classifications to compute supplier risk indexes.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Anomaly Log Feed */}
        <div className="lg:col-span-2 rounded-2xl bg-white border border-red-200/80 shadow-sm overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-red-100 bg-red-50/50 flex items-center gap-3">
            <ShieldAlert className="text-red-600 pulse-indicator" size={18} />
            <h2 className="font-bold text-slate-800">AI Exception Alert Feed (Isolation Forest)</h2>
          </div>
          {anomalies.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm flex-1 flex flex-col justify-center items-center gap-2">
              <Cpu size={32} className="text-slate-300" />
              <span>No scan behavior exceptions currently flagged by ML models.</span>
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-[#f8fafc] text-[11px] font-bold text-slate-500 border-b border-slate-100 uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-3.5">Serial Number</th>
                    <th className="px-6 py-3.5">Batch</th>
                    <th className="px-6 py-3.5">Scan Count</th>
                    <th className="px-6 py-3.5">Last Scanned</th>
                    <th className="px-6 py-3.5">ML Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs bg-white">
                  {anomalies.map((a) => (
                    <tr key={a._id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-900 truncate max-w-[180px]">{a.serial_number}</td>
                      <td className="px-6 py-4">{a.batch_number}</td>
                      <td className="px-6 py-4 text-center font-semibold text-red-600">{a.scan_count} times</td>
                      <td className="px-6 py-4 text-slate-500">{new Date(a.last_scanned).toLocaleString()}</td>
                      <td className="px-6 py-4">
                        <span className="text-[9px] font-bold px-2 py-0.5 rounded border bg-red-50 text-red-700 border-red-200 uppercase tracking-wide">
                          Outlier
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Risk Score Calculator */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Calculator size={20} className="text-blue-600" />
              Risk Index Calculator
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Assesses transaction risk level by submitting supplier parameters to the pre-trained Random Forest classifier.
            </p>

            <form onSubmit={handleCalculateRisk} className="space-y-4 pt-2">
              <div>
                <label className="block text-[10px] text-slate-500 font-bold mb-1 uppercase tracking-wider">Supplier reputation rating (0-100)</label>
                <input
                  type="number" required min="0" max="100"
                  value={calcForm.supplier_rating}
                  onChange={e => setCalcForm({...calcForm, supplier_rating: parseInt(e.target.value) || 0})}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 font-bold mb-1 uppercase tracking-wider">Price Deviation percentage (%)</label>
                <input
                  type="number" required min="0" max="200"
                  value={calcForm.price_discrepancy_percent}
                  onChange={e => setCalcForm({...calcForm, price_discrepancy_percent: parseInt(e.target.value) || 0})}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 font-bold mb-1 uppercase tracking-wider">Transit failures / Failed scans count</label>
                <input
                  type="number" required min="0" max="50"
                  value={calcForm.failed_scans}
                  onChange={e => setCalcForm({...calcForm, failed_scans: parseInt(e.target.value) || 0})}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                />
              </div>

              <div className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-[10px] text-slate-600 font-semibold uppercase">Cold chain temp spike?</span>
                <input
                  type="checkbox"
                  checked={calcForm.transit_temp_anomaly}
                  onChange={e => setCalcForm({...calcForm, transit_temp_anomaly: e.target.checked})}
                  className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                />
              </div>

              <button
                type="submit" disabled={calcLoading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Cpu size={14} />
                <span>{calcLoading ? 'Computing Model Classifier...' : 'Calculate Risk Index'}</span>
              </button>
            </form>
          </div>

          {/* Calculator Results */}
          {calcResult && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 animate-fade-in">
              <div className="flex justify-between items-center">
                <span className="text-[10px] text-slate-500 font-bold uppercase">Predicted Risk Score:</span>
                <span className={`text-lg font-extrabold ${
                  ['High', 'Critical'].includes(calcResult.risk_level) ? 'text-red-600' : 'text-emerald-600'
                }`}>
                  {(calcResult.risk_score * 100).toFixed(0)}%
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Risk Assessment Category:</span>
                <span className={`font-bold uppercase ${
                  ['High', 'Critical'].includes(calcResult.risk_level) ? 'text-red-600 pulse-indicator' : 'text-emerald-600'
                }`}>
                  {calcResult.risk_level}
                </span>
              </div>
              <div className="text-[10px] text-slate-500 leading-normal border-t border-slate-200 pt-2">
                Indicators: {calcResult.details}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AICounterfeitDetection;
