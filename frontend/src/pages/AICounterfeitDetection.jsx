import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { realtimeClient } from '../services/realtime';
import {
  ShieldAlert,
  Cpu,
  Calculator,
  Database,
  Upload,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

const AICounterfeitDetection = () => {
  const [anomalies, setAnomalies] = useState([]);
  const [reports, setReports] = useState([]);
  const [modelStatus, setModelStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  // Training state
  const [trainLoading, setTrainLoading] = useState(false);
  const [csvModelType, setCsvModelType] = useState('random_forest');
  const [csvFile, setCsvFile] = useState(null);
  const [trainMessage, setTrainMessage] = useState('');
  const [trainError, setTrainError] = useState('');

  // Risk Calculator State
  const [calcForm, setCalcForm] = useState({
    supplier_rating: 95,
    price_discrepancy_percent: 5,
    transit_temp_anomaly: false,
    failed_scans: 0,
  });
  const [calcResult, setCalcResult] = useState(null);
  const [calcLoading, setCalcLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [anomRes, repRes, statusRes] = await Promise.all([
        api.ai.getAnomalies(),
        api.ai.getReports(),
        api.ai.getModelStatus(),
      ]);
      setAnomalies(anomRes.data);
      setReports(repRes.data);
      setModelStatus(statusRes.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const unsub = realtimeClient.subscribe((event) => {
      if (['ANOMALY_DETECTED', 'COUNTERFEIT_REPORTED', 'MODEL_RETRAINED', 'REPORT_STATUS_UPDATED'].includes(event.type)) {
        loadData();
      }
    });
    return unsub;
  }, [loadData]);

  const handleTrainFromDb = async () => {
    setTrainError('');
    setTrainMessage('');
    setTrainLoading(true);
    try {
      const res = await api.ai.trainFromDb();
      const warnings = res.data.warnings ? Object.entries(res.data.warnings).map(([k, v]) => `${k}: ${v}`).join(' | ') : '';
      setTrainMessage(`${res.data.message}${warnings ? ` (Note: ${warnings})` : ''}`);
      await loadData();
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (typeof detail === 'object' && detail.errors) {
        setTrainError(`${detail.message} — ${Object.entries(detail.errors).map(([k, v]) => `${k}: ${v}`).join(' | ')}`);
      } else {
        setTrainError(detail || 'Training from MongoDB failed.');
      }
    } finally {
      setTrainLoading(false);
    }
  };

  const handleTrainCsv = async (e) => {
    e.preventDefault();
    if (!csvFile) {
      setTrainError('Please select a CSV dataset file.');
      return;
    }
    setTrainError('');
    setTrainMessage('');
    setTrainLoading(true);
    try {
      const formData = new FormData();
      formData.append('model_type', csvModelType);
      formData.append('file', csvFile);
      const res = await api.ai.trainFromCsv(formData);
      setTrainMessage(res.data.message);
      setCsvFile(null);
      await loadData();
    } catch (err) {
      setTrainError(err.response?.data?.detail || 'CSV training failed.');
    } finally {
      setTrainLoading(false);
    }
  };

  const handleLabelReport = async (reportId, status) => {
    try {
      await api.ai.updateReportStatus(reportId, status);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to update report label.');
    }
  };

  const handleCalculateRisk = async (e) => {
    e.preventDefault();
    setCalcLoading(true);
    setCalcResult(null);
    try {
      const res = await api.ai.predictRisk(calcForm);
      setCalcResult(res.data);
    } catch (err) {
      alert('Failed to compute risk: ' + (err.response?.data?.detail || err.message));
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

  const isoMeta = modelStatus?.isolation_forest_metadata;
  const rfMeta = modelStatus?.random_forest_metadata;
  const counts = modelStatus?.live_database_counts || {};

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 font-sans">
          AI Counterfeit Detection & Real-Data Training Center
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Trains Isolation Forest & Random Forest models on live MongoDB records or real uploaded CSV datasets and reviews real-time scan anomalies.
        </p>
      </div>

      {trainMessage && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle size={16} />
          <span>{trainMessage}</span>
        </div>
      )}
      {trainError && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>{trainError}</span>
        </div>
      )}

      {/* Real-Data Model Training & Metrics Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Database size={20} className="text-blue-600" />
              Train Models on Live Database
            </h2>
            <span className="text-[11px] font-mono bg-slate-100 px-2.5 py-1 rounded-lg text-slate-600">
              Scans: {counts.scans || 0} | Batches: {counts.batches || 0} | Reports: {counts.counterfeit_reports || 0}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
              <div className="font-bold text-slate-800 flex justify-between">
                <span>Isolation Forest</span>
                <span className={modelStatus?.loaded?.isolation_forest_loaded ? 'text-emerald-600' : 'text-amber-600'}>
                  {modelStatus?.loaded?.isolation_forest_loaded ? 'Active' : 'Untrained'}
                </span>
              </div>
              {isoMeta ? (
                <>
                  <div className="text-slate-500">Source: <span className="font-mono text-slate-800">{isoMeta.data_source}</span></div>
                  <div className="text-slate-500">Samples: <strong>{isoMeta.sample_count}</strong> (Anomalies: {isoMeta.predicted_anomalies})</div>
                  {isoMeta.f1_score !== undefined && (
                    <div className="text-slate-500">F1: <strong>{(isoMeta.f1_score * 100).toFixed(1)}%</strong> | Acc: <strong>{(isoMeta.accuracy * 100).toFixed(1)}%</strong></div>
                  )}
                  <div className="text-[10px] text-slate-400">Trained: {new Date(isoMeta.trained_at).toLocaleString()}</div>
                </>
              ) : (
                <div className="text-slate-400">No real-data training metadata recorded yet.</div>
              )}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
              <div className="font-bold text-slate-800 flex justify-between">
                <span>Random Forest</span>
                <span className={modelStatus?.loaded?.random_forest_loaded ? 'text-emerald-600' : 'text-amber-600'}>
                  {modelStatus?.loaded?.random_forest_loaded ? 'Active' : 'Untrained'}
                </span>
              </div>
              {rfMeta ? (
                <>
                  <div className="text-slate-500">Source: <span className="font-mono text-slate-800">{rfMeta.data_source}</span></div>
                  <div className="text-slate-500">Samples: <strong>{rfMeta.sample_count}</strong></div>
                  <div className="text-slate-500">
                    Acc: <strong>{(rfMeta.accuracy * 100).toFixed(1)}%</strong> | F1: <strong>{(rfMeta.f1_score * 100).toFixed(1)}%</strong>
                  </div>
                  <div className="text-[10px] text-slate-400">Trained: {new Date(rfMeta.trained_at).toLocaleString()}</div>
                </>
              ) : (
                <div className="text-slate-400">No real-data training metadata recorded yet.</div>
              )}
            </div>
          </div>

          <button
            onClick={handleTrainFromDb}
            disabled={trainLoading}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 uppercase tracking-wider disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw size={14} className={trainLoading ? 'animate-spin' : ''} />
            <span>{trainLoading ? 'Training on Live MongoDB...' : 'Retrain Models from Live MongoDB Data'}</span>
          </button>
        </div>

        {/* Real CSV Dataset Upload */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-5">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Upload size={20} className="text-blue-600" />
            Train on Real CSV Dataset
          </h2>
          <form onSubmit={handleTrainCsv} className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-wider">Target Model</label>
              <select
                value={csvModelType}
                onChange={(e) => setCsvModelType(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 cursor-pointer"
              >
                <option value="random_forest">Random Forest Risk Classifier</option>
                <option value="isolation_forest">Isolation Forest Scan Anomaly Detector</option>
              </select>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 font-mono">
              {csvModelType === 'random_forest'
                ? 'Required CSV columns: supplier_rating, price_discrepancy_percent, temp_anomaly, failed_scans, label (0/1)'
                : 'Required CSV columns: scan_count, hours_since_last_scan, distance_km, is_expired, location_count [, is_anomaly]'}
            </div>

            <input
              type="file"
              accept=".csv"
              onChange={(e) => setCsvFile(e.target.files[0] || null)}
              className="w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            />

            <button
              type="submit"
              disabled={trainLoading || !csvFile}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all uppercase tracking-wider disabled:opacity-50 cursor-pointer"
            >
              {trainLoading ? 'Uploading & Training...' : 'Upload CSV & Train Model'}
            </button>
          </form>
        </div>
      </div>

      {/* Anomaly Log Feed + Risk Calculator */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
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
                      <td className="px-6 py-4 text-slate-500">
                        {a.last_scanned ? new Date(a.last_scanned).toLocaleString() : 'N/A'}
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-[9px] font-bold px-2 py-0.5 rounded border bg-red-50 text-red-700 border-red-200 uppercase tracking-wide">
                          {a.status || 'Outlier'}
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
              Evaluates supplier transaction risk using the Random Forest classifier trained on real records.
            </p>

            <form onSubmit={handleCalculateRisk} className="space-y-4 pt-2">
              <div>
                <label className="block text-[10px] text-slate-500 font-bold mb-1 uppercase tracking-wider">
                  Supplier reputation rating (0-100)
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  max="100"
                  value={calcForm.supplier_rating}
                  onChange={(e) => setCalcForm({ ...calcForm, supplier_rating: parseInt(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 font-bold mb-1 uppercase tracking-wider">
                  Price Deviation percentage (%)
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  max="200"
                  value={calcForm.price_discrepancy_percent}
                  onChange={(e) => setCalcForm({ ...calcForm, price_discrepancy_percent: parseInt(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 font-bold mb-1 uppercase tracking-wider">
                  Transit failures / Failed scans count
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  max="50"
                  value={calcForm.failed_scans}
                  onChange={(e) => setCalcForm({ ...calcForm, failed_scans: parseInt(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>

              <div className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-[10px] text-slate-600 font-semibold uppercase">Cold chain temp spike?</span>
                <input
                  type="checkbox"
                  checked={calcForm.transit_temp_anomaly}
                  onChange={(e) => setCalcForm({ ...calcForm, transit_temp_anomaly: e.target.checked })}
                  className="w-4 h-4 text-blue-600 rounded border-slate-300 cursor-pointer"
                />
              </div>

              <button
                type="submit"
                disabled={calcLoading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Cpu size={14} />
                <span>{calcLoading ? 'Computing...' : 'Calculate Risk Index'}</span>
              </button>
            </form>
          </div>

          {calcResult && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[10px] text-slate-500 font-bold uppercase">Predicted Risk Score:</span>
                <span
                  className={`text-lg font-extrabold ${
                    ['High', 'Critical'].includes(calcResult.risk_level) ? 'text-red-600' : 'text-emerald-600'
                  }`}
                >
                  {(calcResult.risk_score * 100).toFixed(0)}%
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Category ({calcResult.mode}):</span>
                <span
                  className={`font-bold uppercase ${
                    ['High', 'Critical'].includes(calcResult.risk_level) ? 'text-red-600' : 'text-emerald-600'
                  }`}
                >
                  {calcResult.risk_level}
                </span>
              </div>
              <div className="text-[10px] text-slate-500 border-t border-slate-200 pt-2">
                Indicators: {calcResult.details}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Ground-Truth Labeling Table for Real Training Feedback Loop */}
      <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-white flex justify-between items-center">
          <div>
            <h2 className="font-bold text-slate-800">Incident Verification & Ground-Truth Labeling</h2>
            <p className="text-xs text-slate-500">
              Labeling reports as Confirmed Counterfeit or False Alarm updates ground-truth labels used when retraining Random Forest on live data.
            </p>
          </div>
        </div>
        {reports.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">No counterfeit reports filed yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-[#f8fafc] text-[11px] font-bold text-slate-500 border-b border-slate-100 uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3">Report ID</th>
                  <th className="px-6 py-3">Serial / Medicine</th>
                  <th className="px-6 py-3">Location</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Label Ground Truth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {reports.map((r) => (
                  <tr key={r.report_id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono font-semibold text-slate-900">{r.report_id}</td>
                    <td className="px-6 py-3">
                      <div className="font-mono text-slate-800">{r.serial_number}</div>
                      <div className="text-[10px] text-slate-400">{r.medicine_name || 'Unknown'}</div>
                    </td>
                    <td className="px-6 py-3">{r.location_name}</td>
                    <td className="px-6 py-3 font-semibold">{r.status}</td>
                    <td className="px-6 py-3 text-right space-x-2">
                      <button
                        onClick={() => handleLabelReport(r.report_id, 'Confirmed Counterfeit')}
                        className="px-2.5 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-semibold cursor-pointer"
                      >
                        Confirm Fake
                      </button>
                      <button
                        onClick={() => handleLabelReport(r.report_id, 'False Alarm')}
                        className="px-2.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold cursor-pointer"
                      >
                        False Alarm
                      </button>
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

export default AICounterfeitDetection;
