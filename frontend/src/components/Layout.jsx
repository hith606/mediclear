import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { api, clearApiCache } from '../services/api';
import { prefetchRoute, scheduleIdlePrefetch } from '../utils/prefetch';
import MediCareLogo, { MediCareIcon } from './MediCareLogo';
import { 
  ShieldCheck, LayoutDashboard, Database, QrCode, 
  Truck, HelpCircle, FileText, AlertTriangle, 
  User, LogOut, CheckSquare, Sparkles, Image, Compass,
  Bell, Radio, Settings, Network
} from 'lucide-react';

const Layout = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(() => {
    try {
      const userString = localStorage.getItem('user');
      return userString ? JSON.parse(userString) : null;
    } catch {
      return null;
    }
  });

  const handleLogout = () => {
    clearApiCache();
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    // Check file size (limit to 1.5MB for stable Base64 storage)
    if (file.size > 1.5 * 1024 * 1024) {
      alert("Image is too large. Please select a photo smaller than 1.5MB.");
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
        alert("Failed to update profile picture: " + (err.response?.data?.detail || err.message));
      }
    };
  };

  // Prefetch the user's allowed route chunks during browser idle time for instant navigation.
  useEffect(() => {
    if (!user) return undefined;
    const role = user.role;
    const isConsumer = role === 'Consumer';
    const rolePaths = isConsumer
      ? ['/dashboard', '/verify']
      : {
          Manufacturer: ['/dashboard', '/batches', '/logistics'],
          Distributor: ['/dashboard', '/logistics'],
          Pharmacy: ['/dashboard', '/logistics', '/image-verification'],
          'Regulatory Authority': ['/dashboard', '/image-verification', '/regulatory', '/ai-anomalies'],
        }[role] || ['/dashboard'];
    return scheduleIdlePrefetch(rolePaths);
  }, [user]);

  if (!user) return null;

  const role = user.role;
  const isApproved = user.status === 'Approved' || role === 'Regulatory Authority' || role === 'Consumer';
  const isConsumer = role === 'Consumer';

  // Navigation Links based on Roles
  const navItems = [
    { 
      name: 'Dashboard', 
      path: '/dashboard', 
      icon: LayoutDashboard, 
      roles: ['Manufacturer', 'Distributor', 'Pharmacy', 'Regulatory Authority', 'Consumer'] 
    },
    { 
      name: 'Register Medicine', 
      path: '/batches', 
      icon: QrCode, 
      roles: ['Manufacturer'] 
    },
    { 
      name: 'Custody & Logistics', 
      path: '/logistics', 
      icon: Truck, 
      roles: ['Manufacturer', 'Distributor', 'Pharmacy'] 
    },
    { 
      name: 'OpenCV Authenticator', 
      path: '/image-verification', 
      icon: Image, 
      roles: ['Pharmacy', 'Regulatory Authority'] 
    },
    { 
      name: 'Regulatory Board', 
      path: '/regulatory', 
      icon: ShieldCheck, 
      roles: ['Regulatory Authority'] 
    },
    { 
      name: 'AI Anomaly Center', 
      path: '/ai-anomalies', 
      icon: Sparkles, 
      roles: ['Regulatory Authority'] 
    },
    { 
      name: 'Verify Medicine', 
      path: '/verify', 
      icon: Compass, 
      roles: ['Consumer', 'Manufacturer', 'Distributor', 'Pharmacy', 'Regulatory Authority'] 
    }
  ];

  // Custom nav items for consumer theme
  const consumerNavItems = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { name: 'Verification', path: '/verify', icon: ShieldCheck }
  ];

  const filteredNavItems = isConsumer 
    ? consumerNavItems 
    : navItems.filter(item => item.roles.includes(role));

  return (
    <div className="flex h-screen overflow-hidden bg-[#f4f6fc] text-slate-800">
      {/* Sidebar */}
      <aside className="hidden md:flex flex-col w-64 flex-shrink-0 bg-white border-r border-slate-200/80">
        {/* Sidebar Header */}
        <div className="px-5 py-4 border-b border-slate-100">
          <MediCareLogo
            size="md"
            subtitle={isConsumer ? 'SUPPLY CHAIN ADMIN' : 'SUPPLY INTEGRITY'}
          />
        </div>

        {/* Navigation Items */}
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
                onMouseEnter={() => prefetchRoute(item.path)}
                onFocus={() => prefetchRoute(item.path)}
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

        {/* Sidebar Footer */}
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
              {/* Camera Hover overlay */}
              <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <span className="text-[8px] text-white font-bold font-sans uppercase">Edit</span>
              </div>
              <input 
                type="file" 
                id="avatar-upload" 
                className="hidden" 
                accept="image/*" 
                onChange={handlePhotoUpload} 
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold truncate text-slate-800">{user.full_name}</p>
              <p className="text-[10px] font-medium truncate text-slate-500">{user.role}</p>
            </div>
          </div>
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
        {/* Top Navbar */}
        <header className="flex items-center justify-between px-6 py-4 border-b bg-white border-slate-200/80">
          <div className="flex items-center gap-2.5 md:hidden">
            <MediCareIcon size={32} />
            <span className="font-extrabold text-lg tracking-tight">
              <span className="text-slate-900">Medi</span>
              <span className="text-blue-600">Care</span>
            </span>
          </div>

          <div className="hidden md:flex items-center gap-3">
            <span className="text-xs font-medium px-3 py-1.5 rounded-full bg-white text-slate-700 border border-slate-200 flex items-center gap-1.5 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              Environment: Sandbox Dev
            </span>
            {isApproved ? (
              <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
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
            <div className="text-right">
              <span className="text-xs font-medium text-slate-400">Identity:</span>
              <span className="text-xs font-semibold text-slate-700 ml-1.5">{user.username}</span>
            </div>
          </div>
        </header>

        {/* Dashboard Viewport */}
        <main className="flex-1 overflow-y-auto p-6 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
};

export default Layout;
