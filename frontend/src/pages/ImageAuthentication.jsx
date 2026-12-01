import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { Image, Upload, ShieldCheck, AlertCircle, FileText } from 'lucide-react';

const ImageAuthentication = () => {
  const [catalog, setCatalog] = useState([]);
  const [sku, setSku] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [refFile, setRefFile] = useState(null);

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchCatalog = async () => {
    try {
      const res = await api.medicine.getCatalog();
      setCatalog(res.data);
      if (res.data.length > 0) {
        setSku(res.data[0].sku);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchCatalog();
  }, []);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setImageFile(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!imageFile) {
      setError('Please select a package image file to inspect.');
      return;
    }
    setError('');
    setResult(null);
    setLoading(true);

    const formData = new FormData();
    formData.append('file', imageFile);
    if (sku) {
      formData.append('medicine_sku', sku);
    }
    if (refFile) {
      formData.append('reference_file', refFile);
    }

    try {
      const res = await api.opencv.verifyPackage(formData);
      setResult(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Package comparison pipeline failed.');
    } finally {
      setLoading(false);
    }
  };

  const selectedMed = catalog.find((c) => c.sku === sku);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 font-sans">OpenCV Packaging Authenticator</h1>
        <p className="text-sm text-slate-500 mt-1">
          Compares physical box packaging against real registered manufacturer reference photos using ORB keypoint grids, HSV color histograms, and EasyOCR.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-6">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Upload size={20} className="text-blue-600" />
            Upload Package Photo
          </h2>

          <form onSubmit={handleVerify} className="space-y-5">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                Select Target Medicine Profile
              </label>
              <select
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="">-- Compare using custom reference photo below --</option>
                {catalog.map((c) => (
                  <option key={c.sku} value={c.sku}>
                    {c.name} ({c.sku}) {c.package_image_url ? '• Ref Ready' : '• No Saved Ref'}
                  </option>
                ))}
              </select>
              {selectedMed && !selectedMed.package_image_url && !refFile && (
                <p className="text-[11px] text-amber-700 mt-1.5">
                  This SKU does not have a saved reference photo yet. Upload a reference image below for comparison.
                </p>
              )}
            </div>

            <div className="border-2 border-dashed border-slate-200 hover:border-blue-400 bg-slate-50/50 rounded-xl p-8 text-center transition-colors relative overflow-hidden min-h-[200px] flex items-center justify-center">
              <input type="file" accept="image/*" id="package-img" onChange={handleFileChange} className="hidden" />
              {imagePreview ? (
                <div className="relative group w-full h-full max-h-[250px]">
                  <img src={imagePreview} alt="Preview" className="mx-auto max-h-[240px] rounded-lg object-contain" />
                  <label
                    htmlFor="package-img"
                    className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer text-xs font-semibold text-white rounded-lg"
                  >
                    Replace Suspect Photo
                  </label>
                </div>
              ) : (
                <label htmlFor="package-img" className="cursor-pointer block space-y-3">
                  <div className="inline-flex p-3.5 bg-blue-50 border border-blue-100 rounded-full text-blue-600">
                    <Image size={24} />
                  </div>
                  <div className="text-sm font-semibold text-slate-800">Click to select suspect package photo</div>
                  <div className="text-xs text-slate-400">Supports JPG, PNG, WebP</div>
                </label>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                Optional Reference Package Photo (Overrides or supplies reference if SKU has none)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setRefFile(e.target.files[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 font-semibold text-white text-sm rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Running Computer Vision Pipeline...' : 'Verify Package Authenticity'}
            </button>
          </form>
          {error && <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">{error}</div>}
        </div>

        {/* Results Column */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col justify-center min-h-[400px]">
          {loading ? (
            <div className="text-center space-y-4 py-8">
              <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="text-xs text-slate-500 font-medium">Extracting contour points & comparing pixel distributions...</p>
            </div>
          ) : result ? (
            <div className="space-y-6">
              <div className="text-center border-b border-slate-100 pb-6 space-y-2">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                  Security Index Score
                </span>
                <div className="flex justify-center items-baseline gap-1">
                  <span
                    className={`text-5xl font-extrabold ${
                      result.verdict === 'Authentic' ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {result.confidence_score}%
                  </span>
                </div>
                <div
                  className={`inline-flex px-3 py-1 rounded-full text-xs font-bold border uppercase ${
                    result.verdict === 'Authentic'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {result.verdict}
                </div>
                {result.message && <p className="text-xs text-amber-700 pt-2">{result.message}</p>}
              </div>

              <div className="space-y-3">
                <div className="text-xs text-slate-500 uppercase font-semibold tracking-wider">OpenCV Analysis Breakdown:</div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">Color HSV correlation</span>
                    <span className="text-lg font-bold text-slate-900 mt-1 block">{result.color_similarity}%</span>
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                      ORB Keypoint matches ({result.good_keypoints_matched ?? 0})
                    </span>
                    <span className="text-lg font-bold text-slate-900 mt-1 block">{result.feature_match_score}%</span>
                  </div>
                </div>

                <div
                  className={`p-4 rounded-xl border ${
                    result.tamper_detected
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <AlertCircle size={14} />
                    <span>Structural Wrapper Check:</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{result.tamper_details}</p>
                </div>
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-6">
                <div className="text-xs text-slate-500 uppercase font-semibold tracking-wider flex items-center gap-1.5">
                  <FileText size={14} />
                  <span>OCR Label Extraction ({result.extracted_label_data.ocr_engine || 'easyocr'}):</span>
                </div>
                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 font-mono text-[11px] space-y-2 text-slate-700">
                  <div className="flex justify-between border-b border-slate-200 pb-1.5">
                    <span className="text-slate-500">Read Batch number:</span>
                    <span className="text-slate-900 font-semibold">{result.extracted_label_data.batch_number}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200 pb-1.5">
                    <span className="text-slate-500">Read Expiration date:</span>
                    <span className="text-slate-900 font-semibold">{result.extracted_label_data.expiry_date}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200 pb-1.5">
                    <span className="text-slate-500">Read Strength:</span>
                    <span className="text-slate-900 font-semibold">{result.extracted_label_data.strength}</span>
                  </div>
                  <div className="pt-2 text-[10px] text-slate-500 max-h-[80px] overflow-y-auto leading-relaxed select-all">
                    Raw Stream: {result.extracted_label_data.raw_text}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center space-y-3 py-8 text-slate-400">
              <ShieldCheck size={40} className="mx-auto text-slate-300" />
              <p className="text-xs">Submit a photo to execute feature-correlation audits against real references.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ImageAuthentication;
