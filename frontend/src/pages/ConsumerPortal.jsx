import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import { api } from '../services/api';
import GeoMap from '../components/GeoMap';
import LocationSearchInput from '../components/LocationSearchInput';
import { getBrowserCoordinates, getBrowserCoordinatesDetailed, reverseGeocode } from '../utils/geo';
import {
  Compass, ShieldCheck, ShieldAlert, CheckCircle,
  AlertTriangle, Star, Calendar, MessageSquare, Send, Globe, Camera,
  HelpCircle, QrCode, ArrowRight, ArrowLeft
} from 'lucide-react';

const TRANSLATIONS = {
  en: {
    title: "Public Medicine Verification Portal",
    subtitle: "Instantly check drug authenticity, expiry timelines, and recall orders.",
    verify_btn: "Verify Medicine",
    enter_serial: "Enter unique serialization number...",
    scan_sim: "Simulate Camera Scanner",
    safety_eval: "Safety Evaluation:",
    composition: "Drug Composition Details:",
    generic: "Generic Formula",
    sku: "System SKU",
    strength: "Strength",
    expiry: "Expiry Date",
    mfg: "Manufactured By",
    report_btn: "File Suspect Counterfeit Report",
    reporter_details: "Reporter Coordinates & Details:",
    desc: "Describe anomaly (e.g., color mismatch, torn seal)",
    location: "Scan Location (City, Clinic)",
    submit_rep: "Dispatch Incident Alert",
    feedback_title: "How was your experience?",
    rating: "Rate Verification Accuracy",
    submit_fb: "Submit Feedback",
    usage: "Prescribed Use / Indications"
  },
  hi: {
    title: "सार्वजनिक औषधि सत्यापन पोर्टल",
    subtitle: "दवा की प्रामाणिकता, समाप्ति समयरेखा और रिकॉल आदेशों की तुरंत जांच करें।",
    verify_btn: "दवा सत्यापित करें",
    enter_serial: "अद्वितीय क्रमांकन संख्या दर्ज करें...",
    scan_sim: "कैमरा स्कैनर सिम्युलेट करें",
    safety_eval: "सुरक्षा मूल्यांकन:",
    composition: "दवा संरचना विवरण:",
    generic: "जेनेरिक फार्मूला",
    sku: "सिस्टम SKU",
    strength: "शक्ति",
    expiry: "समाप्ति तिथि",
    mfg: "निर्माता",
    report_btn: "संदिग्ध नकली दवा की रिपोर्ट दर्ज करें",
    reporter_details: "रिपोर्टर स्थान और विवरण:",
    desc: "विसंगति का वर्णन करें (जैसे, टूटी हुई सील, भिन्न रंग)",
    location: "स्कैन स्थान (शहर, क्लिनಿಕ)",
    submit_rep: "घटना चेतावनी भेजें",
    feedback_title: "भारत में आपका अनुभव कैसा रहा?",
    rating: "सत्यापन सटीकता का मूल्यांकन करें",
    submit_fb: "प्रतिक्रिया सबमिट करें",
    usage: "निर्धारित उपयोग / संकेत"
  },
  kn: {
    title: "ಸಾರ್ವಜನಿಕ ಔಷಧ ಪರಿಶೀಲನಾ ಪೋರ್ಟಲ್",
    subtitle: "ಔಷಧದ ದೃಢೀಕರಣ, ಮುಕ್ತಾಯ ಸಮಯ ಮತ್ತು ಮರುಸ್ಥಾಪನೆ ಆದೇಶಗಳನ್ನು ತಕ್ಷಣವೇ ಪರಿಶೀಲಿಸಿ.",
    verify_btn: "ಔಷಧವನ್ನು ಪರಿಶೀಲಿಸಿ",
    enter_serial: "ವಿಶಿಷ್ಟ ಸರಣಿ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ...",
    scan_sim: "ಕ್ಯಾಮೆರಾ ಸ್ಕ್ಯಾನರ್ ಅನ್ನು ಸಿಮ್ಯುಲೇಟ್ ಮಾಡಿ",
    safety_eval: "ಸುರಕ್ಷತಾ ಮೌಲ್ಯಮಾಪನ:",
    composition: "ಔಷಧ ಸಂಯೋಜನೆ ವಿವರಗಳು:",
    generic: "ಜೆನೆರಿಕ್ ಫಾರ್ಮುಲಾ",
    sku: "ಸಿಸ್ಟಮ್ SKU",
    strength: "ಸಾಮರ್ಥ್ಯ",
    expiry: "ಮುಕ್ತಾಯ ದಿನಾಂಕ",
    mfg: "ತಯಾರಕರು",
    report_btn: "ಶಂಕಿತ ನಕಲಿ ವರದಿ ದಾಖಲಿಸಿ",
    reporter_details: "ವರದಿಗಾರರ ವಿವರಗಳು:",
    desc: "ವ್ಯತ್ಯಾಸಗಳನ್ನು ವಿವರಿಸಿ (ಉದಾಹರಣೆಗೆ, ಬಣ್ಣ ಹೊಂದಾಣಿಕೆಯಾಗದಿರುವುದು, ಹರಿದ ಮುದ್ರೆ)",
    location: "ಸ್ಕ್ಯಾನ್ ಸ್ಥಳ (ನಗರ, ಕ್ಲಿನಿಕ್)",
    submit_rep: "ಘಟನೆಯ ಎಚ್ಚರಿಕೆಯನ್ನು ಕಳುಹಿಸಿ",
    feedback_title: "ನಿಮ್ಮ ಅನುಭವ ಹೇಗಿತ್ತು?",
    rating: "ಪರಿಶೀಲನೆಯ ನಿಖರತೆಯನ್ನು ರೇಟ್ ಮಾಡಿ",
    submit_fb: "ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಸಲ್ಲಿಸಿ",
    usage: "ಶಿಫಾರಸು ಮಾಡಿದ ಬಳಕೆ / ಸೂಚನೆಗಳು"
  }
};
// 3
const extractSerialAndSigFromInput = (input) => {
  const text = input.trim();
  if (!text) return { serial: '', sig: '' };

  if (text.startsWith('http://') || text.startsWith('https://')) {
    try {
      const url = new URL(text);
      const serialParam = url.searchParams.get('serial') || url.searchParams.get('code') || '';
      const sigParam = url.searchParams.get('sig') || '';
      if (serialParam) {
        return { serial: serialParam, sig: sigParam };
      }

      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length > 0 && parts[parts.length - 1] !== 'verify') {
        return { serial: parts[parts.length - 1], sig: sigParam };
      }
    } catch (e) {
      console.error("Error parsing URL:", e);
    }
  }

  let serial = text;
  let sig = '';
  if (text.includes('serial=')) {
    const parts = text.split('serial=');
    serial = parts[parts.length - 1].split('&')[0];
  } else if (text.includes('code=')) {
    const parts = text.split('code=');
    serial = parts[parts.length - 1].split('&')[0];
  } else if (text.includes('/')) {
    const parts = text.split('/');
    serial = parts[parts.length - 1];
  }

  if (text.includes('sig=')) {
    sig = text.split('sig=')[1].split('&')[0];
  }

  return { serial, sig };
};

const MedicalBriefcaseIcon = () => (
  <svg className="w-6 h-6 text-blue-600 flex-shrink-0 animate-pulse" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
    <path fillRule="evenodd" clipRule="evenodd" d="M8 3C7.44772 3 7 3.44772 7 4V6H4C2.89543 6 2 6.89543 2 8V18C2 19.1046 2.89543 20 4 20H20C21.1046 20 22 19.1046 22 18V8C22 6.89543 21.1046 6 20 6H17V4C17 3.44772 16.5523 3 16 3H8ZM9 5V6H15V5H9ZM4 8H20V18H4V8ZM11 10H13V12H15V14H13V16H11V14H9V12H11V10Z" />
  </svg>
);

const BarcodeIcon = () => (
  <svg className="w-6 h-6 text-slate-400 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" xmlns="http://www.w3.org/2000/svg">
    <path d="M5 5H3v14h2M19 5h2v14h-2M8 7v10M12 7v10M16 7v10" />
  </svg>
);

const HistoryIcon = () => (
  <svg className="w-5 h-5 text-blue-600 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" xmlns="http://www.w3.org/2000/svg">
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5M12 7v5l4 2" />
  </svg>
);

const ConsumerPortal = () => {
  const navigate = useNavigate();
  const [lang, setLang] = useState('en');
  const [serial, setSerial] = useState('');
  const [qrSig, setQrSig] = useState('');

  const [verification, setVerification] = useState(null);
  const [timeline, setTimeline] = useState([]);
  // Stores shipment origin/destination route summary to show From -> To and planned delivery pin.
  const [routeMeta, setRouteMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Scanner States
  const [isScanning, setIsScanning] = useState(false);
  const scannerRef = useRef(null);
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');

  // Counterfeit Report Form State
  const [reportForm, setReportForm] = useState({
    location_name: '',
    description: '',
    email: '',
    phone: '',
    lat: '',
    lng: ''
  });
  const [reportingOpen, setReportingOpen] = useState(false);
  const [reportMapFocus, setReportMapFocus] = useState(null);

  // Feedback State
  const [feedback, setFeedback] = useState({ rating: 5, comments: '' });
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  const t = TRANSLATIONS[lang];

  // Clean up scanner on unmount
  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(err => console.error(err));
      }
    };
  }, []);

  // Dynamic Body Styling for public light theme portal
  useEffect(() => {
    const originalBg = document.body.style.backgroundColor;
    const originalColor = document.body.style.color;
    const originalClass = document.body.className;

    document.body.style.backgroundColor = '#f8fafc';
    document.body.style.color = '#1e293b';
    document.body.className = 'bg-[#f8fafc] text-slate-800 font-sans';

    return () => {
      document.body.style.backgroundColor = originalBg;
      document.body.style.color = originalColor;
      document.body.className = originalClass;
    };
  }, []);
  //4
  const handleVerifyText = async (code, explicitSig = null) => {
    if (!code) return;

    const parsed = extractSerialAndSigFromInput(code);
    const serialCode = parsed.serial;
    const signature = explicitSig !== null ? explicitSig : (parsed.sig || qrSig);
    if (!serialCode) return;

    setSerial(serialCode);
    setQrSig(signature || '');
    setError(''); setVerification(null); setTimeline([]); setRouteMeta(null); setSuccess(''); setReportingOpen(false); setLoading(true);

    try {
      const coords = await getBrowserCoordinates({ timeout: 1200 });
      const params = {};
      if (signature) params.sig = signature;
      if (coords) {
        params.latitude = coords.latitude;
        params.longitude = coords.longitude;
      }
      // Fetch verification + supply-chain GPS timeline concurrently
      const [res, timelineRes] = await Promise.all([
        api.consumer.verify(serialCode, params),
        api.tracking.getTimeline(serialCode).catch(() => ({ data: { timeline: [] } })),
      ]);
      setVerification(res.data);
      setTimeline(timelineRes.data?.timeline || []);
      setRouteMeta({
        origin_location: timelineRes.data?.origin_location || timelineRes.data?.timeline?.[0]?.location || null,
        origin_coordinates: timelineRes.data?.origin_coordinates || timelineRes.data?.timeline?.[0]?.coordinates || null,
        destination_location: timelineRes.data?.destination_location || null,
        destination_coordinates: timelineRes.data?.destination_coordinates || null,
      });
    } catch (err) {
      setError(err.response?.data?.detail || 'Serial code verification failed. This serial is unregistered in our system database.');
      // Open reporting automatically for unregistered codes
      setReportingOpen(true);
    } finally {
      setLoading(false);
    }
  };

  // Auto-verify when opened directly from a phone camera QR scan (/verify?serial=...&sig=...)
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const urlSerial = searchParams.get('serial') || searchParams.get('code');
    const urlSig = searchParams.get('sig') || '';
    if (urlSerial) {
      setSerial(urlSerial);
      setQrSig(urlSig);
      handleVerifyText(urlSerial, urlSig);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleVerify = async (e) => {
    e?.preventDefault();
    handleVerifyText(serial);
  };
  //review web cam opens
  const startScanning = async () => {
    setIsScanning(true);
    setError('');
    setVerification(null);

    try {
      //web cam
      const devices = await Html5Qrcode.getCameras();
      if (!devices || devices.length === 0) {
        throw new Error("No camera devices found.");
      }
      setCameras(devices);

      // Auto-detect a real webcam device if possible (instead of virtual driver/OBS)
      let defaultCamera = devices[0];
      for (const device of devices) {
        const label = device.label.toLowerCase();
        if (label.includes('webcam') || label.includes('integrated') || label.includes('usb') || label.includes('front')) {
          defaultCamera = device;
          break;
        }
      }
      setSelectedCameraId(defaultCamera.id);

      const html5QrCode = new Html5Qrcode("qr-reader");
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        defaultCamera.id,
        {
          fps: 24, // Higher frame rate for faster detection
        },
        async (decodedText) => {
          const parsed = extractSerialAndSigFromInput(decodedText);
          setSerial(parsed.serial);
          setQrSig(parsed.sig);
          setIsScanning(false);
          try {
            await html5QrCode.stop();
          } catch (stopErr) {
            console.error("Error stopping scanner:", stopErr);
          }
          scannerRef.current = null;
          handleVerifyText(parsed.serial, parsed.sig);
        },
        () => {
          // Silence noise/no QR detected frames
        }
      );
    } catch (err) {
      console.error("Camera scan error:", err);
      setError("Camera access is required. Please verify permissions or select another method.");
      setIsScanning(false);
      scannerRef.current = null;
    }
  };

  const switchCamera = async (cameraId) => {
    if (!scannerRef.current) return;
    setSelectedCameraId(cameraId);

    try {
      await scannerRef.current.stop();
    } catch (err) {
      console.error("Error stopping scanner during switch:", err);
    }

    try {
      const html5QrCode = new Html5Qrcode("qr-reader");
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        cameraId,
        {
          fps: 24,
        },
        async (decodedText) => {
          const parsed = extractSerialAndSigFromInput(decodedText);
          setSerial(parsed.serial);
          setQrSig(parsed.sig);
          setIsScanning(false);
          try {
            await html5QrCode.stop();
          } catch (stopErr) {
            console.error("Error stopping scanner:", stopErr);
          }
          scannerRef.current = null;
          handleVerifyText(parsed.serial, parsed.sig);
        },
        () => {
          // Silence noise
        }
      );
    } catch (err) {
      console.error("Error starting camera during switch:", err);
      setError("Failed to start the selected camera.");
      setIsScanning(false);
      scannerRef.current = null;
    }
  };

  const stopScanning = async () => {
    setIsScanning(false);
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch (err) {
        console.error("Error stopping scanner:", err);
      }
      scannerRef.current = null;
    }
  };

  const handleSimulateScan = () => {
    // If camera scanner is active, stop it first
    if (isScanning) {
      stopScanning();
    }
    // Inject a valid seed code to show active scan details easily
    const demoCodes = [
      'MC-SKU-ASP-500-B-ASP-001-0001', // Authentic Aspirin
      'MC-SKU-AMX-250-B-AMX-003-0002', // Recalled Amoxicillin
      'MC-UNREGISTERED-9999'           // Counterfeit
    ];
    // Cycle codes
    const randomCode = demoCodes[Math.floor(Math.random() * demoCodes.length)];
    setSerial(randomCode);
    setQrSig('');
    setVerification(null);
    setError('');
  };

  const handleReportSubmit = async (e) => {
    e.preventDefault();
    setError(''); setSuccess(''); setLoading(true);
    try {
      await api.consumer.reportCounterfeit({
        serial_number: serial,
        location_name: reportForm.location_name,
        description: reportForm.description,
        reporter_email: reportForm.email || null,
        reporter_phone: reportForm.phone || null,
        latitude: parseFloat(reportForm.lat) || null,
        longitude: parseFloat(reportForm.lng) || null
      });
      setSuccess('Incident reported successfully. National Regulatory Inspectors have been notified.');
      setReportForm({ location_name: '', description: '', email: '', phone: '', lat: '', lng: '' });
      setReportingOpen(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to submit report.');
    } finally {
      setLoading(false);
    }
  };

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    setFeedbackSuccess('');
    try {
      await api.consumer.submitFeedback({
        serial_number: serial,
        rating: feedback.rating,
        comments: feedback.comments
      });
      setFeedbackSuccess('Thank you for your feedback!');
      setFeedback({ rating: 5, comments: '' });
    } catch (err) {
      console.error(err);
    }
  };

  // Navigates back within the app, falling back cleanly to Dashboard or Login when opened directly.
  const handleGoBack = () => {
    const hasToken = Boolean(localStorage.getItem('token'));
    const sameOriginReferrer =
      document.referrer && document.referrer.startsWith(window.location.origin);
    if (sameOriginReferrer && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(hasToken ? '/dashboard' : '/login');
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-800 font-sans flex flex-col justify-between">

      {/* Top Navbar */}
      <header className="bg-white border-b border-gray-100 py-4 px-6 md:px-12 flex items-center justify-between shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleGoBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 hover:text-slate-900 border border-gray-200 rounded-lg transition-colors cursor-pointer"
            title="Go Back"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
          <MedicalBriefcaseIcon />
          <span className="font-semibold text-lg text-blue-700 font-sans tracking-tight">MediCare Enterprise</span>
        </div>

        <div className="flex items-center gap-4 text-slate-500">
          {/* Language Selector */}
          <div className="flex items-center gap-1.5 border border-gray-200 rounded-lg px-2 py-1 bg-white hover:bg-slate-50 transition-colors">
            <Globe size={14} className="text-slate-400" />
            <select
              value={lang}
              onChange={e => setLang(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-600 focus:outline-none cursor-pointer"
            >
              <option value="en">English (EN)</option>
              <option value="hi">हिन्दी (HI)</option>
              <option value="kn">ಕನ್ನಡ (KN)</option>
            </select>
          </div>

          <button className="hover:text-blue-600 transition-colors p-1 cursor-pointer" title="Security Integrity">
            <ShieldCheck size={20} />
          </button>
          <button className="hover:text-blue-600 transition-colors p-1 cursor-pointer" title="Help & Support">
            <HelpCircle size={20} />
          </button>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-12 md:py-16 flex flex-col items-center justify-center">

        {/* Centered Hero Icon */}
        <div className="w-16 h-16 bg-[#e6efff] rounded-2xl flex items-center justify-center mb-6 shadow-sm shadow-blue-100">
          <ShieldCheck size={32} className="text-blue-600" />
        </div>

        {/* Headings */}
        <h1 className="text-3xl md:text-4xl font-bold text-slate-900 text-center tracking-tight mb-3">
          {t.title}
        </h1>
        <p className="text-sm md:text-base text-slate-500 text-center max-w-xl mx-auto mb-10 leading-relaxed">
          {t.subtitle}
        </p>

        {/* Verification Card */}
        <div className="w-full max-w-2xl bg-white rounded-[24px] border border-gray-100 shadow-[0_10px_30px_rgba(0,0,0,0.02)] p-6 md:p-8 mb-8">

          {/* QR Scanner Container */}
          {isScanning && (
            <div className="mb-6 space-y-4">
              <div className="relative border border-gray-200 rounded-2xl bg-black max-w-sm mx-auto aspect-square overflow-hidden shadow-lg transition-all duration-300">
                <div id="qr-reader" className="w-full h-full" />
                <div className="absolute inset-0 border-2 border-dashed border-blue-500/50 pointer-events-none rounded-xl m-10 animate-pulse flex items-center justify-center">
                  <span className="bg-black/60 text-[10px] text-blue-400 px-2 py-0.5 rounded uppercase font-semibold tracking-wider">Align QR Code</span>
                </div>
              </div>
              {cameras.length > 1 && (
                <div className="flex flex-col items-center gap-1.5 py-1">
                  <label className="text-[10px] text-gray-400 uppercase font-semibold tracking-wider">Select Active Webcam</label>
                  <select
                    value={selectedCameraId}
                    onChange={(e) => switchCamera(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:border-blue-500 max-w-xs cursor-pointer"
                  >
                    {cameras.map((cam) => (
                      <option key={cam.id} value={cam.id}>
                        {cam.label || `Webcam ${cameras.indexOf(cam) + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleVerify} className="space-y-6">
            {/* Barcode/Input block */}
            <div className="relative flex items-center border border-gray-200 rounded-xl px-4 py-3 bg-slate-50/50 focus-within:bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
              <BarcodeIcon />
              <input
                type="text"
                required
                placeholder={t.enter_serial}
                value={serial}
                onChange={e => { setSerial(e.target.value); setQrSig(''); }}
                className="w-full bg-transparent text-slate-800 text-sm md:text-base placeholder-slate-400 focus:outline-none font-mono ml-3"
              />
            </div>

            {/* Action buttons row */}
            <div className="flex items-center justify-between">
              <div className="flex flex-col items-start">
                <button
                  type="button"
                  onClick={isScanning ? stopScanning : startScanning}
                  className={`px-5 py-2.5 font-semibold rounded-xl text-sm transition-all flex items-center gap-2 cursor-pointer ${isScanning
                    ? 'bg-red-50 text-red-600 hover:bg-red-100'
                    : 'bg-[#e6efff] hover:bg-[#dbe7ff] text-blue-600'
                    }`}
                >
                  <QrCode size={16} />
                  {isScanning ? 'Cancel' : 'Scan QR'}
                </button>

                <button
                  type="button"
                  onClick={handleSimulateScan}
                  className="mt-2 text-xs text-blue-600 hover:underline font-semibold cursor-pointer"
                >
                  {t.scan_sim}
                </button>
              </div>

              <button
                type="submit"
                disabled={loading || isScanning}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-sm transition-all disabled:opacity-50 flex items-center gap-2 shadow-sm shadow-blue-200 cursor-pointer"
              >
                {loading ? 'Verifying...' : t.verify_btn}
                <ArrowRight size={16} />
              </button>
            </div>
          </form>
        </div>

        {/* General Alert */}
        {success && (
          <div className="w-full max-w-2xl mb-8 p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl text-xs font-semibold flex items-center gap-2">
            <CheckCircle size={16} className="text-emerald-500 flex-shrink-0" />
            <span>{success}</span>
          </div>
        )}
        {error && (
          <div className="w-full max-w-2xl mb-8 p-4 bg-red-50 border border-red-100 text-red-700 rounded-2xl text-xs font-semibold space-y-1">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-red-500 flex-shrink-0" />
              <p className="font-bold">{error}</p>
            </div>
            <p className="text-[10px] text-red-500/80 ml-6">This serial number is unregistered. Please lodge a suspect counterfeiting report immediately.</p>
          </div>
        )}

        {/* Verification Ledger result */}
        {verification && (
          <div className="w-full max-w-2xl space-y-6 animate-fade-in mb-8">

            {/* Safety Status card */}
            <div className={`p-6 rounded-2xl border text-center space-y-3 ${verification.safety_status === 'Authentic'
              ? 'bg-emerald-50/55 border-emerald-100 text-emerald-800'
              : verification.safety_status === 'Suspicious'
              ? 'bg-amber-50/75 border-amber-200 text-amber-900'
              : 'bg-red-50/55 border-red-100 text-red-800'
              }`}>
              <span className="text-xs uppercase tracking-wider font-semibold block opacity-75">{t.safety_eval}</span>
              <div className="flex items-center justify-center gap-2">
                {verification.safety_status === 'Authentic'
                  ? <CheckCircle size={28} className="text-emerald-600" />
                  : <AlertTriangle size={28} className={`${verification.safety_status === 'Suspicious' ? 'text-amber-600' : 'text-red-600'} pulse-indicator`} />
                }
                <span className="text-2xl font-bold">{verification.safety_status}</span>
              </div>
              <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">{verification.safety_message}</p>
            </div>

            {/* 3-Layer Verification Breakdown */}
            {verification.checks && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className={`p-4 rounded-2xl border space-y-1.5 ${
                  verification.checks.digital_identity.status === 'pass'
                    ? 'bg-emerald-50/50 border-emerald-200'
                    : verification.checks.digital_identity.status === 'warn'
                    ? 'bg-amber-50/50 border-amber-200'
                    : 'bg-red-50/60 border-red-200'
                }`}>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">1. Digital Identity</span>
                  <div className="text-xs font-bold text-slate-900">{verification.checks.digital_identity.label}</div>
                  <p className="text-[11px] text-slate-600 leading-snug">{verification.checks.digital_identity.detail}</p>
                </div>

                <div className={`p-4 rounded-2xl border space-y-1.5 ${
                  verification.checks.batch_and_ai.status === 'pass'
                    ? 'bg-emerald-50/50 border-emerald-200'
                    : verification.checks.batch_and_ai.status === 'warn'
                    ? 'bg-amber-50/50 border-amber-200'
                    : 'bg-red-50/60 border-red-200'
                }`}>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">2. Batch & AI Telemetry</span>
                  <div className="text-xs font-bold text-slate-900">{verification.checks.batch_and_ai.label}</div>
                  <p className="text-[11px] text-slate-600 leading-snug">{verification.checks.batch_and_ai.detail}</p>
                </div>

                <div className="p-4 rounded-2xl border bg-white border-slate-200/80 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">3. Custody & Packaging</span>
                  <div className="text-xs font-bold text-slate-900">
                    {verification.checks.supply_chain.current_owner_name} ({verification.checks.supply_chain.current_owner_role})
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    Status: {verification.checks.supply_chain.custody_status} • Ref Box: {verification.medicine?.has_reference_image ? 'Uploaded Photo' : 'SKU Blueprint'}
                  </p>
                </div>
              </div>
            )}

            {/* Medicine Supply Chain GPS Tracking Map */}
            {timeline.length > 0 && (
              <div className="p-6 md:p-8 bg-white rounded-2xl border border-gray-100 shadow-[0_4px_12px_rgba(0,0,0,0.01)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                  <h2 className="text-sm font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                    <Compass size={18} className="text-blue-600" />
                    Medicine Supply Chain Journey (GPS Tracked)
                  </h2>
                  {(routeMeta?.origin_location || routeMeta?.destination_location) && (
                    <div className="text-[11px] text-slate-600 flex items-center gap-1.5 flex-wrap">
                      {routeMeta.origin_location && (
                        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md font-medium">
                          From: {routeMeta.origin_location}
                        </span>
                      )}
                      {routeMeta.origin_location && routeMeta.destination_location && <span>→</span>}
                      {routeMeta.destination_location && (
                        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md font-medium">
                          To: {routeMeta.destination_location}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <GeoMap
                  height="240px"
                  emptyText="No GPS coordinates recorded for this shipment yet."
                  markers={[
                    ...timeline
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
                    ...(routeMeta?.destination_coordinates && !timeline.some((ev) => ev.action === 'Received')
                      ? [{
                          lat: routeMeta.destination_coordinates.lat,
                          lng: routeMeta.destination_coordinates.lng,
                          title: `Planned Destination — ${routeMeta.destination_location || 'Recipient Node'}`,
                          subtitle: 'Expected Delivery Hub',
                          color: '#10b981',
                        }]
                      : []),
                  ]}
                  routePoints={timeline
                    .filter((ev) => ev.coordinates)
                    .map((ev) => [ev.coordinates.lat, ev.coordinates.lng])}
                  plannedRoute={
                    routeMeta?.origin_coordinates && routeMeta?.destination_coordinates
                      ? [
                          [routeMeta.origin_coordinates.lat, routeMeta.origin_coordinates.lng],
                          [routeMeta.destination_coordinates.lat, routeMeta.destination_coordinates.lng],
                        ]
                      : []
                  }
                />
                <div className="space-y-2 pt-1">
                  {timeline.map((ev, i) => (
                    <div key={i} className="flex items-center justify-between text-xs bg-slate-50 border border-slate-100 rounded-xl px-3.5 py-2">
                      <div>
                        <span className="font-bold text-slate-800">{ev.action}</span>
                        <span className="text-slate-500 ml-2">• {ev.location} ({ev.actor_name})</span>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">{new Date(ev.timestamp).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Medicine Metadata */}
            <div className="p-6 md:p-8 bg-white rounded-2xl border border-gray-100 shadow-[0_4px_12px_rgba(0,0,0,0.01)] space-y-5">
              <h2 className="text-sm font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3">
                <ShieldCheck size={18} className="text-blue-500" />
                {t.composition}
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-sans text-xs">
                <div className="bg-slate-50/70 p-4 border border-slate-100 rounded-xl space-y-1">
                  <span className="text-slate-400 block uppercase font-semibold tracking-wider text-[10px]">Medicine Brand</span>
                  <span className="text-sm font-bold text-slate-800">{verification.medicine.name}</span>
                </div>
                <div className="bg-slate-50/70 p-4 border border-slate-100 rounded-xl space-y-1">
                  <span className="text-slate-400 block uppercase font-semibold tracking-wider text-[10px]">{t.generic}</span>
                  <span className="text-sm font-bold text-slate-800">{verification.medicine.generic_name}</span>
                </div>
                <div className="bg-slate-50/70 p-4 border border-slate-100 rounded-xl space-y-1">
                  <span className="text-slate-400 block uppercase font-semibold tracking-wider text-[10px]">{t.sku}</span>
                  <span className="text-sm text-slate-800 font-mono font-semibold">{verification.medicine.sku}</span>
                </div>
                <div className="bg-slate-50/70 p-4 border border-slate-100 rounded-xl space-y-1">
                  <span className="text-slate-400 block uppercase font-semibold tracking-wider text-[10px]">{t.strength}</span>
                  <span className="text-sm text-slate-800 font-semibold">{verification.medicine.strength} ({verification.medicine.formulation})</span>
                </div>
                <div className="bg-slate-50/70 p-4 border border-slate-100 rounded-xl space-y-1">
                  <span className="text-slate-400 block uppercase font-semibold tracking-wider text-[10px]">{t.expiry}</span>
                  <span className={`text-sm font-semibold ${verification.is_expired ? 'text-red-600' : 'text-slate-800'}`}>
                    {verification.medicine.expiry_date.split('T')[0]} {verification.is_expired && '(EXPIRED)'}
                  </span>
                </div>
                <div className="bg-slate-50/70 p-4 border border-slate-100 rounded-xl space-y-1">
                  <span className="text-slate-400 block uppercase font-bold tracking-wider text-[10px]">{t.mfg}</span>
                  <span className="text-sm font-extrabold text-slate-800">{verification.medicine.manufacturer_name}</span>
                </div>
              </div>

              {/* Medicine Usage Block */}
              {verification.medicine.description && (
                <div className="mt-4 bg-blue-50/40 border border-blue-100/50 p-4 rounded-xl space-y-1.5 font-sans text-xs">
                  <span className="text-blue-600 flex items-center gap-1.5 uppercase font-semibold tracking-wider text-[10px]">
                    <Compass size={14} />
                    {t.usage}
                  </span>
                  <p className="text-slate-600 text-xs md:text-sm leading-relaxed font-medium">
                    {verification.medicine.description}
                  </p>
                </div>
              )}
            </div>

            {/* Verification Feedback Form */}
            <div className="p-6 md:p-8 bg-white rounded-2xl border border-gray-100 shadow-[0_4px_12px_rgba(0,0,0,0.01)] space-y-5">
              <h2 className="text-sm font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3">
                <MessageSquare size={18} className="text-blue-500" />
                {t.feedback_title}
              </h2>
              {feedbackSuccess ? (
                <div className="p-3 bg-emerald-50 border border-emerald-100 text-emerald-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                  <CheckCircle size={14} className="text-emerald-500" />
                  <span>{feedbackSuccess}</span>
                </div>
              ) : (
                <form onSubmit={handleFeedbackSubmit} className="space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 font-semibold">{t.rating}:</span>
                    <div className="flex gap-1 text-amber-400">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star} type="button"
                          onClick={() => setFeedback({ ...feedback, rating: star })}
                          className="hover:scale-110 active:scale-95 transition-transform cursor-pointer"
                        >
                          <Star size={20} fill={feedback.rating >= star ? "currentColor" : "none"} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <textarea
                      rows="2" required placeholder="Add comments on verification speed or package condition..."
                      value={feedback.comments}
                      onChange={e => setFeedback({ ...feedback, comments: e.target.value })}
                      className="w-full px-4 py-3 text-xs bg-slate-50 border border-gray-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 transition-all resize-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    {t.submit_fb}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Suspect Counterfeit Reporting Form */}
        {reportingOpen && (
          <div className="w-full max-w-2xl p-6 md:p-8 bg-white rounded-2xl border border-red-100 shadow-[0_4px_16px_rgba(239,68,68,0.03)] space-y-6 animate-fade-in mb-8">
            <h2 className="text-lg font-semibold text-red-700 flex items-center gap-2 border-b border-red-50 pb-3">
              <AlertTriangle size={20} className="text-red-500" />
              {t.report_btn}
            </h2>

            <form onSubmit={handleReportSubmit} className="space-y-4">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">{t.reporter_details}</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="email" placeholder="Your Email (Optional)"
                    value={reportForm.email}
                    onChange={e => setReportForm({ ...reportForm, email: e.target.value })}
                    className="px-4 py-2.5 text-xs bg-slate-50 border border-gray-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
                  />
                  <input
                    type="text" placeholder="Your Phone (Optional)"
                    value={reportForm.phone}
                    onChange={e => setReportForm({ ...reportForm, phone: e.target.value })}
                    className="px-4 py-2.5 text-xs bg-slate-50 border border-gray-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Pin Pharmacy / Suspect Location on Map</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const { coords, errorMessage } = await getBrowserCoordinatesDetailed();
                      if (coords) {
                        const lat = Number(coords.latitude.toFixed(6));
                        const lng = Number(coords.longitude.toFixed(6));
                        setReportForm((prev) => ({ ...prev, lat, lng }));
                        setReportMapFocus({ lat, lng, key: Date.now() });
                        const place = await reverseGeocode(lat, lng);
                        setReportForm((prev) => ({
                          ...prev,
                          location_name: place,
                        }));
                      } else if (errorMessage) {
                        setError(errorMessage);
                      }
                    }}
                    className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Use My GPS
                  </button>
                </div>

                {/* Interactive map lets consumers pin suspect pharmacies or shops via click, GPS, or search */}
                <GeoMap
                  height="190px"
                  focusPoint={reportMapFocus}
                  onMapClick={async ({ lat, lng }) => {
                    const roundedLat = Number(lat.toFixed(6));
                    const roundedLng = Number(lng.toFixed(6));
                    setReportForm((prev) => ({ ...prev, lat: roundedLat, lng: roundedLng }));
                    const place = await reverseGeocode(roundedLat, roundedLng);
                    setReportForm((prev) => ({ ...prev, location_name: place }));
                  }}
                  markers={
                    reportForm.lat !== '' &&
                    reportForm.lng !== '' &&
                    Number.isFinite(parseFloat(reportForm.lat)) &&
                    Number.isFinite(parseFloat(reportForm.lng))
                      ? [
                          {
                            lat: parseFloat(reportForm.lat),
                            lng: parseFloat(reportForm.lng),
                            title: reportForm.location_name || 'Suspect Incident Location',
                            subtitle: 'Reported Counterfeit Pin',
                            color: '#dc2626',
                          },
                        ]
                      : []
                  }
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">{t.location}</label>
                    <LocationSearchInput
                      value={reportForm.location_name}
                      required
                      placeholder="Type city/pharmacy, use GPS, or click map"
                      onChange={(val) => setReportForm({ ...reportForm, location_name: val })}
                      onSelect={(item) => {
                        setError('');
                        setReportForm((prev) => ({
                          ...prev,
                          location_name: item.displayName,
                          lat: item.lat,
                          lng: item.lng,
                        }));
                        setReportMapFocus({ lat: item.lat, lng: item.lng, key: Date.now() });
                      }}
                      onError={setError}
                      inputClassName="flex-1 px-4 py-2.5 text-xs bg-slate-50 border border-gray-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
                      buttonClassName="px-3 py-2.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-gray-200 rounded-xl cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Lat / Lng coordinates</label>
                    <div className="flex gap-2">
                      <input
                        type="number" step="any" placeholder="Lat"
                        value={reportForm.lat}
                        onChange={e => setReportForm({ ...reportForm, lat: e.target.value })}
                        className="w-full px-2 py-2.5 text-xs bg-slate-50 border border-gray-200 rounded-xl text-slate-800 text-center focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
                      />
                      <input
                        type="number" step="any" placeholder="Lng"
                        value={reportForm.lng}
                        onChange={e => setReportForm({ ...reportForm, lng: e.target.value })}
                        className="w-full px-2 py-2.5 text-xs bg-slate-50 border border-gray-200 rounded-xl text-slate-800 text-center focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">{t.desc}</label>
                <textarea
                  rows="3" required placeholder="Detail the packaging abnormalities..."
                  value={reportForm.description}
                  onChange={e => setReportForm({ ...reportForm, description: e.target.value })}
                  className="w-full px-4 py-2.5 text-xs bg-slate-50 border border-gray-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-all resize-none"
                />
              </div>

              <button
                type="submit" disabled={loading}
                className="w-full py-3 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-xl text-sm transition-all cursor-pointer"
              >
                {t.submit_rep}
              </button>
            </form>
          </div>
        )}

        {/* Feature Columns */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-3xl mt-4">
          {/* Authenticity Guaranteed */}
          <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.01)] flex items-start gap-4 hover:shadow-md transition-shadow duration-200">
            <div className="p-2.5 bg-emerald-50 rounded-xl text-emerald-600 flex-shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="font-semibold text-slate-800 text-sm mb-1 leading-snug">Authenticity Guaranteed</h3>
              <p className="text-xs text-slate-400 leading-normal">Verify against manufacturer records.</p>
            </div>
          </div>

          {/* Traceability */}
          <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.01)] flex items-start gap-4 hover:shadow-md transition-shadow duration-200">
            <div className="p-2.5 bg-blue-50 rounded-xl text-blue-600 flex-shrink-0">
              <HistoryIcon />
            </div>
            <div>
              <h3 className="font-semibold text-slate-800 text-sm mb-1 leading-snug">Traceability</h3>
              <p className="text-xs text-slate-400 leading-normal">Track the complete supply chain journey.</p>
            </div>
          </div>

          {/* Recall Alerts */}
          <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.01)] flex items-start gap-4 hover:shadow-md transition-shadow duration-200">
            <div className="p-2.5 bg-red-50 rounded-xl text-red-600 flex-shrink-0">
              <AlertTriangle size={20} />
            </div>
            <div>
              <h3 className="font-semibold text-slate-800 text-sm mb-1 leading-snug">Recall Alerts</h3>
              <p className="text-xs text-slate-400 leading-normal">Instant notification of any active recall orders.</p>
            </div>
          </div>
        </div>

      </main>

      {/* Footer Banner */}
      <footer className="w-full bg-[#f3f6fc] border-t border-gray-200/50 py-6 px-6 md:px-12 flex flex-col md:flex-row justify-between items-center gap-4 text-xs">
        <div className="text-slate-500 font-medium text-center md:text-left">
          © 2026 MediCare Systems. All rights reserved. Clinical Data Integrity Verified.
        </div>
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-slate-600">
          <a href="#privacy" className="hover:text-blue-600 transition-colors font-semibold">Privacy Policy</a>
          <a href="#compliance" className="hover:text-blue-600 transition-colors font-semibold">Compliance Standards</a>
          <a href="#terms" className="hover:text-blue-600 transition-colors font-semibold">Terms of Service</a>
          <a href="#support" className="hover:text-blue-600 transition-colors font-semibold">Contact Support</a>
        </div>
      </footer>

    </div>
  );
};

export default ConsumerPortal;
