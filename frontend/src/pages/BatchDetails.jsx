import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../services/api';
import { QrCode, Download, ArrowLeft, Calendar, ShieldCheck, Tag } from 'lucide-react';

const BatchDetails = () => {
  const { batchNum } = useParams();
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSerial, setSelectedSerial] = useState(null);

  const fetchDetails = async () => {
    try {
      const res = await api.medicine.getBatchDetails(batchNum);
      setDetails(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load batch serialization.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetails();
  }, [batchNum]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (error || !details) {
    return (
      <div className="max-w-md mx-auto mt-8 p-6 bg-red-50 border border-red-200 text-red-700 rounded-xl text-center">
        <ArrowLeft className="cursor-pointer inline-block mb-3" onClick={() => window.history.back()} />
        <p className="font-semibold text-sm">{error || 'Batch serialization record not found.'}</p>
      </div>
    );
  }

  const { batch, qrs } = details;

  return (
    <div className="space-y-8">
      {/* Back Button */}
      <Link to="/batches" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors">
        <ArrowLeft size={16} />
        <span>Return to Batch Registry</span>
      </Link>

      {/* Batch Overview Card */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col md:flex-row gap-6 justify-between items-start md:items-center">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="p-2.5 bg-blue-50 border border-blue-100 rounded-xl text-blue-600">
              <Tag size={20} />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 font-sans">Batch {batch.batch_number}</h1>
              <p className="text-xs text-slate-500">Registered SKU: <strong className="text-slate-900">{batch.medicine_sku}</strong></p>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-2">
            <span className="flex items-center gap-1.5"><Calendar size={14} /> Manufactured: {batch.manufacture_date.split('T')[0]}</span>
            <span className="flex items-center gap-1.5"><Calendar size={14} /> Expiration: {batch.expiry_date.split('T')[0]}</span>
          </div>
        </div>

        <div className="text-right space-y-1.5">
          <div className="text-xs text-slate-500 font-semibold">Total Serialized Output:</div>
          <div className="text-2xl font-extrabold text-slate-900">{batch.quantity} units</div>
          <span className={`inline-block text-[10px] font-bold px-2.5 py-0.5 rounded border ${batch.status === 'Active'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-red-50 text-red-700 border-red-200'
            }`}>
            Status: {batch.status}
          </span>
        </div>
      </div>

      {/* QR Codes Grid */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <QrCode size={18} className="text-blue-600" />
          Production Line QR Label Serialization Ledger
          <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
            <ShieldCheck size={12} />
            HMAC-SHA256 Signed
          </span>
        </h2>
        <p className="text-xs text-slate-500">
          Showing unit QR labels. Click any code below to expand a high-resolution print overlay.
        </p>

        {/* for review */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
          {qrs.map((item) => (
            <div
              key={item.serial}
              onClick={() => setSelectedSerial(item)}
              className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-sm hover:shadow-md hover:border-blue-300 transition-all flex flex-col items-center gap-3 cursor-pointer text-center relative group"
            >
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-100 relative overflow-hidden">
                {/* for review delete*/}
                <img src={item.qr_base64} alt={item.serial} className="w-24 h-24" />
                <div className="absolute inset-0 bg-blue-950/70 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="text-xs font-semibold text-white">Inspect</span>
                </div>
              </div>
              <div className="text-[10px] font-semibold text-slate-500 truncate w-full select-all font-mono">
                {/* for review delete*/}
                {item.serial.split('-').pop()}
              </div>
            </div>
          ))}
        </div>
        {batch.quantity > 50 && (
          <p className="text-center text-xs text-slate-500 pt-4">
            Truncated at 50 labels. Complete listing containing all {batch.quantity} codes can be exported as database reports.
          </p>
        )}
      </div>
      {/* for review */}
      {/* Modal Inspector Overlay */}
      {selectedSerial && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="w-full max-w-sm p-6 rounded-2xl bg-white border border-slate-200 shadow-xl text-center space-y-6">
            <h3 className="text-lg font-bold text-slate-900 font-sans">Print Serial Label</h3>

            <div className="inline-block bg-slate-50 p-6 rounded-xl border border-slate-200">
              <img src={selectedSerial.qr_base64} alt={selectedSerial.serial} className="w-48 h-48" />
            </div>

            <div className="space-y-1 text-xs">
              <span className="text-slate-500 block uppercase font-semibold tracking-wide">Unique Global QR Code Hash:</span>
              <code className="text-slate-800 block bg-slate-50 border border-slate-200 p-2.5 rounded-lg font-mono select-all">
                {selectedSerial.serial}
              </code>
              {selectedSerial.signature && (
                <div className="pt-2">
                  <span className="text-slate-500 block uppercase font-semibold tracking-wide">HMAC-SHA256 Signature:</span>
                  <code className="text-blue-700 block bg-blue-50 border border-blue-100 p-2 rounded-lg font-mono select-all">
                    {selectedSerial.signature}
                  </code>
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <a
                href={selectedSerial.qr_base64}
                download={`label-${selectedSerial.serial}.png`}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold rounded-xl text-sm transition-all flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Download size={14} />
                <span>Save PNG</span>
              </a>
              <button
                onClick={() => setSelectedSerial(null)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-sm transition-all cursor-pointer"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BatchDetails;
