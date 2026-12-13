import React, { useState, useEffect } from 'react';
import { api, getCachedData, setCachedData } from '../services/api';
import { QrCode, FileText, Upload, Plus, Download, ChevronRight, Layers, Table } from 'lucide-react';
import { Link } from 'react-router-dom';

const BatchRegistration = () => {
  const cached = getCachedData('medicine:batches_and_catalog');
  const [catalog, setCatalog] = useState(() => cached?.catalog ?? []);
  const [batches, setBatches] = useState(() => cached?.batches ?? []);
  const [activeTab, setActiveTab] = useState('register-batch');
  
  // Single Drug Form
  const [drugForm, setDrugForm] = useState({
    name: '', generic_name: '', sku: '', formulation: 'Tablet', strength: '', active_ingredients: '', description: ''
  });
  const [referenceFile, setReferenceFile] = useState(null);
  const [existingRefSku, setExistingRefSku] = useState('');
  const [existingRefFile, setExistingRefFile] = useState(null);
  // Single Batch Form
  const [batchForm, setBatchForm] = useState({
    batch_number: '', medicine_sku: '', quantity: 10, manufacture_date: '', expiry_date: ''
  });
  // CSV Upload
  const [csvFile, setCsvFile] = useState(null);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchCatalogAndBatches = async () => {
    try {
      const [catRes, batRes] = await Promise.all([
        api.medicine.getCatalog(),
        api.medicine.getBatches(),
      ]);
      setCatalog(catRes.data);
      setBatches(batRes.data);
      setCachedData('medicine:batches_and_catalog', {
        catalog: catRes.data,
        batches: batRes.data,
      });
      
      // Auto-set first SKU if available
      if (catRes.data.length > 0) {
        setBatchForm(prev => ({ ...prev, medicine_sku: catRes.data[0].sku }));
        setExistingRefSku(prev => prev || catRes.data[0].sku);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchCatalogAndBatches();
  }, []);

  const handleDrugSubmit = async (e) => {
    e.preventDefault();
    setError(''); setSuccess(''); setLoading(true);
    try {
      const ingredients = drugForm.active_ingredients.split(',').map(i => i.trim());
      await api.medicine.createCatalog({ ...drugForm, active_ingredients: ingredients });
      if (referenceFile) {
        const refData = new FormData();
        refData.append('file', referenceFile);
        await api.medicine.uploadReferenceImage(drugForm.sku, refData);
      }
      setSuccess(
        referenceFile
          ? 'Drug and genuine packaging reference photo registered successfully!'
          : 'Drug registered successfully in national catalog!'
      );
      setDrugForm({ name: '', generic_name: '', sku: '', formulation: 'Tablet', strength: '', active_ingredients: '', description: '' });
      setReferenceFile(null);
      await fetchCatalogAndBatches();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to register drug.');
    } finally {
      setLoading(false);
    }
  };

  const handleExistingReferenceUpload = async (e) => {
    e.preventDefault();
    if (!existingRefSku || !existingRefFile) {
      setError('Select a Drug SKU and reference packaging photo.');
      return;
    }
    setError(''); setSuccess(''); setLoading(true);
    try {
      const refData = new FormData();
      refData.append('file', existingRefFile);
      await api.medicine.uploadReferenceImage(existingRefSku, refData);
      setSuccess(`Updated genuine reference packaging photo for ${existingRefSku}.`);
      setExistingRefFile(null);
      await fetchCatalogAndBatches();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to upload reference image.');
    } finally {
      setLoading(false);
    }
  };

  const handleBatchSubmit = async (e) => {
    e.preventDefault();
    setError(''); setSuccess(''); setLoading(true);
    try {
      // Ensure ISO string dates
      const mfg = new Date(batchForm.manufacture_date).toISOString();
      const exp = new Date(batchForm.expiry_date).toISOString();
      
      const res = await api.medicine.createBatch({
        ...batchForm,
        manufacture_date: mfg,
        expiry_date: exp
      });
      setSuccess(`Batch ${batchForm.batch_number} created with ${batchForm.quantity} serial units!`);
      setBatchForm({ batch_number: '', medicine_sku: catalog[0]?.sku || '', quantity: 10, manufacture_date: '', expiry_date: '' });
      await fetchCatalogAndBatches();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to register batch.');
    } finally {
      setLoading(false);
    }
  };

  const handleCsvUpload = async (e) => {
    e.preventDefault();
    if (!csvFile) {
      setError('Please select a CSV file.');
      return;
    }
    setError(''); setSuccess(''); setLoading(true);
    const formData = new FormData();
    formData.append('file', csvFile);

    try {
      const res = await api.medicine.bulkUploadBatches(formData);
      setSuccess(res.data.message);
      setCsvFile(null);
      await fetchCatalogAndBatches();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'object' ? `${detail.message} - Errors: ${detail.errors.join(', ')}` : detail || 'CSV Upload failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 font-sans">Medicine Serializer & Batch Board</h1>
        <p className="text-sm text-slate-500 mt-1">Register chemical drug profiles, generate QR serials, and download production-line labels.</p>
      </div>

      {/* Alert Messages */}
      {success && <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold">{success}</div>}
      {error && <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">{error}</div>}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab('register-batch')}
          className={`pb-4 px-4 text-sm font-semibold transition-all cursor-pointer ${activeTab === 'register-batch' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-slate-500 hover:text-slate-800'}`}
        >
          Generate Serialization Batch
        </button>
        <button
          onClick={() => setActiveTab('register-drug')}
          className={`pb-4 px-4 text-sm font-semibold transition-all cursor-pointer ${activeTab === 'register-drug' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-slate-500 hover:text-slate-800'}`}
        >
          Register Drug Profile
        </button>
        <button
          onClick={() => setActiveTab('batches-list')}
          className={`pb-4 px-4 text-sm font-semibold transition-all cursor-pointer ${activeTab === 'batches-list' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-slate-500 hover:text-slate-800'}`}
        >
          View Registered Batches
        </button>
      </div>

      {/* Tab content */}
      {activeTab === 'register-batch' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Form */}
          <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-6">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <QrCode size={20} className="text-blue-600" />
              Single Batch Serialization
            </h2>
            {catalog.length === 0 ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs leading-relaxed">
                ⚠️ Catalogue Empty: You must register a Drug Profile before you can generate a manufacturing batch.
              </div>
            ) : (
              <form onSubmit={handleBatchSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Batch Number</label>
                    <input
                      type="text" required placeholder="e.g. B-ASP-001"
                      value={batchForm.batch_number}
                      onChange={e => setBatchForm({...batchForm, batch_number: e.target.value})}
                      className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Select Drug SKU</label>
                    <select
                      value={batchForm.medicine_sku}
                      onChange={e => setBatchForm({...batchForm, medicine_sku: e.target.value})}
                      className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 cursor-pointer"
                    >
                      {catalog.map(c => <option key={c.sku} value={c.sku}>{c.name} ({c.sku})</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Production Quantity (Units to Serialize)</label>
                  <input
                    type="number" required min="1" max="1000"
                    value={batchForm.quantity}
                    onChange={e => setBatchForm({...batchForm, quantity: parseInt(e.target.value) || 0})}
                    className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Manufacture Date</label>
                    <input
                      type="date" required
                      value={batchForm.manufacture_date}
                      onChange={e => setBatchForm({...batchForm, manufacture_date: e.target.value})}
                      className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Expiry Date</label>
                    <input
                      type="date" required
                      value={batchForm.expiry_date}
                      onChange={e => setBatchForm({...batchForm, expiry_date: e.target.value})}
                      className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                    />
                  </div>
                </div>

                <button
                  type="submit" disabled={loading}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 font-semibold text-white text-sm rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {loading ? 'Generating Serial QR codes...' : 'Generate Serialization Ledger'}
                </button>
              </form>
            )}
          </div>

          {/* Bulk CSV Upload */}
          <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col justify-between">
            <div className="space-y-6">
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Upload size={20} className="text-blue-600" />
                Bulk CSV Serialization Upload
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Upload batch specifications in bulk using a CSV spreadsheet. The system will auto-match catalog SKUs, 
                verify formatting, generate unit-level QR hashes, and create serialization scan entries.
              </p>
              
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wide mb-2">Required CSV Column Fields:</p>
                <code className="text-[10px] text-slate-700 block bg-white p-2.5 rounded-lg border border-slate-200 select-all font-mono">
                  batch_number,medicine_sku,quantity,manufacture_date,expiry_date
                </code>
                <span className="text-[10px] text-slate-500 block mt-2">Example date format: YYYY-MM-DD</span>
              </div>
            </div>

            <form onSubmit={handleCsvUpload} className="space-y-4 mt-6">
              <div className="border-2 border-dashed border-slate-200 hover:border-blue-400 bg-slate-50/50 rounded-xl p-6 text-center transition-colors">
                <input
                  type="file" accept=".csv" id="csv-input"
                  onChange={e => setCsvFile(e.target.files[0])}
                  className="hidden"
                />
                <label htmlFor="csv-input" className="cursor-pointer block space-y-2">
                  <div className="inline-flex p-3 bg-blue-50 border border-blue-100 rounded-full text-blue-600"><Upload size={20} /></div>
                  <div className="text-sm font-semibold text-slate-800">{csvFile ? csvFile.name : 'Select CSV file'}</div>
                  <div className="text-xs text-slate-400">Max size 5MB</div>
                </label>
              </div>

              <button
                type="submit" disabled={loading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 font-semibold text-white text-sm rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
              >
                {loading ? 'Processing CSV sheets...' : 'Upload & Parse Batches'}
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'register-drug' && (
        <div className="p-6 max-w-2xl mx-auto rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-6">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Plus size={20} className="text-blue-600" />
            Register Chemical Profile in Catalog
          </h2>
          <form onSubmit={handleDrugSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Medicine Brand Name</label>
                <input
                  type="text" required placeholder="e.g. Aspirin 500mg"
                  value={drugForm.name}
                  onChange={e => setDrugForm({...drugForm, name: e.target.value})}
                  className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Generic Salt Name</label>
                <input
                  type="text" required placeholder="e.g. Acetylsalicylic Acid"
                  value={drugForm.generic_name}
                  onChange={e => setDrugForm({...drugForm, generic_name: e.target.value})}
                  className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Unique Drug SKU</label>
                <input
                  type="text" required placeholder="e.g. SKU-ASP-500"
                  value={drugForm.sku}
                  onChange={e => setDrugForm({...drugForm, sku: e.target.value})}
                  className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Formulation type</label>
                <select
                  value={drugForm.formulation}
                  onChange={e => setDrugForm({...drugForm, formulation: e.target.value})}
                  className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 cursor-pointer"
                >
                  <option value="Tablet">Tablet</option>
                  <option value="Capsule">Capsule</option>
                  <option value="Liquid">Liquid / Syrup</option>
                  <option value="Injection">Injection</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Dosage Strength</label>
                <input
                  type="text" required placeholder="e.g. 500mg, 10ml"
                  value={drugForm.strength}
                  onChange={e => setDrugForm({...drugForm, strength: e.target.value})}
                  className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Active Ingredients (Comma separated)</label>
              <input
                type="text" required placeholder="Acetylsalicylic Acid 500mg, Potato starch"
                value={drugForm.active_ingredients}
                onChange={e => setDrugForm({...drugForm, active_ingredients: e.target.value})}
                className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Therapeutic Description</label>
              <textarea
                rows="3" placeholder="Brief details about the drug composition, standard storage temperature, etc."
                value={drugForm.description}
                onChange={e => setDrugForm({...drugForm, description: e.target.value})}
                className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 resize-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                Genuine Box Reference Photo (Optional — Used by OpenCV)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={e => setReferenceFile(e.target.files[0] || null)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
              />
            </div>

            <button
              type="submit" disabled={loading}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 font-semibold text-white text-sm rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Registering Salt...' : 'Save Drug Profile to Network'}
            </button>
          </form>

          {catalog.length > 0 && (
            <form onSubmit={handleExistingReferenceUpload} className="pt-6 border-t border-slate-100 space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Upload / Update Reference Photo for Existing SKU
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <select
                  value={existingRefSku}
                  onChange={e => setExistingRefSku(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  {catalog.map(c => (
                    <option key={c.sku} value={c.sku}>
                      {c.name} ({c.sku}) {c.package_image_url ? '✓ Photo Set' : '• Blueprint Only'}
                    </option>
                  ))}
                </select>
                <input
                  type="file"
                  accept="image/*"
                  onChange={e => setExistingRefFile(e.target.files[0] || null)}
                  className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-blue-50 file:text-blue-700 cursor-pointer"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !existingRefFile}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Save Reference Photo
              </button>
            </form>
          )}
        </div>
      )}

      {activeTab === 'batches-list' && (
        <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 bg-white">
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <Layers size={18} className="text-blue-600" />
              Registered Manufacturing Batches
            </h2>
          </div>
          {batches.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">No batches registered.</div>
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
                    <th className="px-6 py-3.5 text-right">Label Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {batches.map((b) => (
                    <tr key={b._id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-900">
                        <Link to={`/batches/${b.batch_number}`} className="hover:underline text-blue-600 flex items-center gap-1">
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
                      <td className="px-6 py-4 text-right">
                        <Link
                          to={`/batches/${b.batch_number}`}
                          className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 font-semibold"
                        >
                          <span>Manage Serials</span>
                          <ChevronRight size={14} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default BatchRegistration;
