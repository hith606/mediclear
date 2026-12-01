import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { api } from '../services/api';
import { realtimeClient } from '../services/realtime';
import {
  ShieldCheck,
  LayoutDashboard,
  QrCode,
  Truck,
  Sparkles,
  Image,
  Compass,
  User,
  LogOut,
  Bell,
  Mail,
} from 'lucide-react';

const Layout = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [toast, setToast] = useState(null);
  const [showAlerts, setShowAlerts] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState('');

  useEffect(() => {
    const userString = localStorage.getItem('user');
    if (userString) {
      setUser(JSON.parse(userString));
    }

    realtimeClient.connect();
    const unsubStatus = realtimeClient.subscribeStatus(setWsConnected);
    const unsubEvents = realtimeClient.subscribe((event) => {
      if (
        [
          'ANOMALY_DETECTED',
          'COUNTERFEIT_REPORTED',
          'BATCH_RECALLED',
          'USER_PENDING_APPROVAL',
          'SHIPMENT_CREATED',
          'SHIPMENT_RECEIVED',
          'MODEL_RETRAINED',
        ].includes(event.type)
      ) {
        const labelMap = {
          ANOMALY_DETECTED: `AI Anomaly: ${event.data?.serial_number || ''} (${event.data?.location_name || ''})`,
          COUNTERFEIT_REPORTED: `Counterfeit Report: ${event.data?.serial_number || ''}`,
          BATCH_RECALLED: `Batch Recalled: ${event.data?.batch_number || ''}`,
          USER_PENDING_APPROVAL: `New Node Pending: ${event.data?.username || ''} (${event.data?.role || ''})`,
          SHIPMENT_CREATED: `Shipment Created: ${event.data?.shipment_id || ''}`,
          SHIPMENT_RECEIVED: `Shipment Received: ${event.data?.shipment_id || ''}`,
          MODEL_RETRAINED: `AI Models Retrained (${event.data?.source || 'live'})`,
        };
        const msg = labelMap[event.type] || event.type;
        setLiveAlerts((prev) => [{ id: Date.now(), type: event.type, msg, ts: event.timestamp }, ...prev].slice(0, 15));
        setToast({ type: event.type, msg });
        setTimeout(() => setToast(null), 5000);
      }
    });

    return () => {
      unsubStatus();
      unsubEvents();
    };
  }, []);

  const handleLogout = () => {
    realtimeClient.disconnect();
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  const handleSendTestEmail = async () => {
    setEmailStatusMsg('Sending...');
    try {
      const res = await api.auth.sendTestEmail({});
      setEmailStatusMsg(res.data.message);
    } catch (err) {
      setEmailStatusMsg(err.response?.data?.detail || 'Email test failed.');
    }
    setTimeout(() => setEmailStatusMsg(''), 5000);
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      alert('Image is too large. Please select a photo smaller than 1.5MB.');
      return;
    }

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onloadend = async () => {
      const base64String = reader.result;
      try {
        await api.auth.updateProfile({ profile_picture: base64String });
        const updatedUser = { ...user, profile_picture: base64String };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setUser(updatedUser);
      } catch (err) {
        alert('Failed to update profile picture: ' + (err.response?.data?.detail || err.message));
      }
    };
  };

  if (!user) return null;

  const role = user.role;
  const isApproved = user.status === 'Approved' || role === 'Regulatory Authority' || role === 'Consumer';
  const isConsumer = role === 'Consumer';

  const navItems = [
    {
      name: 'Dashboard',
      path: '/dashboard',
      icon: LayoutDashboard,
      roles: ['Manufacturer', 'Distributor', 'Pharmacy', 'Regulatory Authority', 'Consumer'],
    },
    { name: 'Register Medicine', path: '/batches', icon: QrCode, roles: ['Manufacturer'] },
    { name: 'Custody & Logistics', path: '/logistics', icon: Truck, roles: ['Manufacturer', 'Distributor', 'Pharmacy'] },
    { name: 'OpenCV Authenticator', path: '/image-verification', icon: Image, roles: ['Pharmacy', 'Regulatory Authority'] },
    { name: 'Regulatory Board', path: '/regulatory', icon: ShieldCheck, roles: ['Regulatory Authority'] },
    { name: 'AI Anomaly Center', path: '/ai-anomalies', icon: Sparkles, roles: ['Regulatory Authority'] },
    {
      name: 'Verify Medicine',
      path: '/verify',
      icon: Compass,
      roles: ['Consumer', 'Manufacturer', 'Distributor', 'Pharmacy', 'Regulatory Authority'],
    },
  ];

  const consumerNavItems = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { name: 'Verification', path: '/verify', icon: ShieldCheck },
  ];

  const filteredNavItems = isConsumer ? consumerNavItems : navItems.filter((item) => item.roles.includes(role));

  return (
    <div className="flex h-screen overflow-hidden bg-[#f4f6fc] text-slate-800">
      {/* Sidebar */}
      <aside className="hidden md:flex flex-col w-64 flex-shrink-0 bg-white border-r border-slate-200/80">
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-100">
          <div className="p-2 bg-blue-600 rounded-xl text-white shadow-sm shadow-blue-500/20">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h1 className="text-base font-extrabold font-sans tracking-tight leading-none text-blue-600">
              MediClear
            </h1>
            <span className="text-[10px] font-sans uppercase tracking-wider font-bold block mt-1 text-slate-500">
              Real-Time Integrity
            </span>
          </div>
        </div>

        <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
          {filteredNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            const isDisabled = !isApproved && item.path !== '/dashboard' && item.path !== '/verify';
            if (isDisabled) return null;

            return (
              <Link
                key={item.name}
                to={item.path}
                className={`flex items-center gap-3 px-4 py-3 text-sm font-medium rounded-xl transition-all duration-150 ${
                  isActive
                    ? 'bg-blue-50/80 text-[#1e52d3] border-r-4 border-[#1e52d3] rounded-r-none font-semibold'
                    : 'text-slate-500 hover:bg-slate-100/70 hover:text-slate-800 border border-transparent'
                }`}
              >
                <Icon size={18} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <div
              className="relative group cursor-pointer flex-shrink-0"
              onClick={() => document.getElementById('avatar-upload').click()}
              title="Click to update profile photo"
            >
              {user.profile_picture ? (
                <img
                  src={user.profile_picture}
                  alt="Avatar"
                  className="w-10 h-10 rounded-full object-cover border border-slate-200"
                />
              ) : (
                <div className="flex items-center justify-center w-10 h-10 rounded-full bg-slate-100 text-slate-400 border border-slate-200">
                  <User size={18} />
                </div>
              )}
              <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <span className="text-[8px] text-white font-bold font-sans uppercase">Edit</span>
              </div>
              <input type="file" id="avatar-upload" className="hidden" accept="image/*" onChange={handlePhotoUpload} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold truncate text-slate-800">{user.full_name}</p>
              <p className="text-[10px] font-medium truncate text-slate-500">{user.role}</p>
            </div>
          </div>

          <button
            onClick={handleSendTestEmail}
            className="flex items-center justify-center gap-2 w-full px-3 py-2 text-xs font-semibold rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/70 cursor-pointer transition-colors"
            title={`Send a test authentication email to ${user.email}`}
          >
            <Mail size={13} />
            <span>Test Auth Email</span>
          </button>

          <button
            onClick={handleLogout}
            className="flex items-center justify-center gap-2.5 w-full px-3 py-2 text-xs font-semibold rounded-lg transition-all duration-150 bg-slate-100 hover:bg-red-50 hover:text-red-600 text-slate-700 border border-slate-200/60 hover:border-red-200 cursor-pointer"
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-col flex-1 overflow-hidden">
        <header className="flex items-center justify-between px-6 py-4 border-b bg-white border-slate-200/80 relative">
          <div className="flex items-center gap-3 md:hidden">
            <ShieldCheck size={28} className="text-blue-600" />
            <span className="font-bold text-lg text-slate-800">MediClear</span>
          </div>

          <div className="hidden md:flex items-center gap-3">
            <span
              className={`text-xs font-medium px-3 py-1.5 rounded-full bg-white border flex items-center gap-1.5 shadow-sm ${
                wsConnected ? 'text-emerald-700 border-emerald-200' : 'text-amber-700 border-amber-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`}
              ></span>
              {wsConnected ? 'Real-Time Stream: Live' : 'Real-Time Stream: Connecting...'}
            </span>
            {isApproved ? (
              <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                Node Active & Verified
              </span>
            ) : (
              <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                Awaiting Regulatory Clearance
              </span>
            )}
          </div>

          <div className="flex items-center gap-4">
            {emailStatusMsg && (
              <span className="text-xs font-medium text-blue-700 bg-blue-50 px-3 py-1 rounded-lg border border-blue-200">
                {emailStatusMsg}
              </span>
            )}
            <div className="relative">
              <button
                onClick={() => setShowAlerts(!showAlerts)}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 relative cursor-pointer"
                title="Real-Time Event Feed"
              >
                <Bell size={16} />
                {liveAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                    {liveAlerts.length}
                  </span>
                )}
              </button>
              {showAlerts && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-50 space-y-2 max-h-72 overflow-y-auto">
                  <div className="text-xs font-bold text-slate-700 border-b border-slate-100 pb-1.5 flex justify-between">
                    <span>Live Network Events</span>
                    <button onClick={() => setLiveAlerts([])} className="text-[10px] text-blue-600 hover:underline cursor-pointer">
                      Clear
                    </button>
                  </div>
                  {liveAlerts.length === 0 ? (
                    <div className="text-xs text-slate-400 py-4 text-center">No live events yet in this session.</div>
                  ) : (
                    liveAlerts.map((a) => (
                      <div key={a.id} className="text-[11px] p-2 rounded-lg bg-slate-50 border border-slate-100">
                        <div className="font-semibold text-slate-800">{a.msg}</div>
                        <div className="text-[9px] text-slate-400 mt-0.5">
                          {a.ts ? new Date(a.ts).toLocaleTimeString() : 'Just now'}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="text-right">
              <span className="text-xs font-medium text-slate-400">Identity:</span>
              <span className="text-xs font-semibold text-slate-700 ml-1.5">{user.username}</span>
            </div>
          </div>
        </header>

        {toast && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-blue-600 text-white text-xs font-semibold shadow-md flex items-center justify-between">
            <span>LIVE EVENT: {toast.msg}</span>
            <button onClick={() => setToast(null)} className="text-white/80 hover:text-white ml-4 cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-6 md:p-8">{children}</main>
      </div>
    </div>
  );
};

export default Layout;
